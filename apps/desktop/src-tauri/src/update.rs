// SPDX-License-Identifier: GPL-3.0-or-later
//! Updates published on GitHub Releases. See ADR-0009.
//!
//! Checks and downloads run in the background and give way to playback. Nothing is installed
//! until the viewer asks for it or closes the application.
use crate::player;
use serde::Serialize;
use std::{
    fs::File,
    path::Path,
    sync::{
        Mutex, MutexGuard, PoisonError,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};
use tauri::{
    AppHandle, Emitter, Manager, Runtime,
    utils::{config::BundleType, platform::bundle_type},
};
use tauri_plugin_updater::{Error, Update, UpdaterExt};
use tokio::sync::watch;

type Result<T> = std::result::Result<T, &'static str>;

/// What the page shows. Sent as the `update` event after every change.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub(super) enum Status {
    #[default]
    Idle,
    /// This copy does not come from a published installer.
    Unsupported,
    Checking,
    Current,
    /// The download starts after playback.
    Waiting {
        version: String,
    },
    Downloading {
        version: String,
        received: u64,
        total: Option<u64>,
    },
    Ready {
        version: String,
    },
    Failed {
        error: &'static str,
    },
}

pub(super) struct Updates {
    supported: bool,
    /// Install what was downloaded when the application closes.
    automatic: AtomicBool,
    running: tokio::sync::Mutex<()>,
    status: Mutex<Status>,
    /// Kept in memory, so the verified installer cannot be replaced before it runs.
    ready: Mutex<Option<(Update, Vec<u8>)>>,
    copies: Option<File>,
}

fn lock<T>(value: &Mutex<T>) -> MutexGuard<'_, T> {
    value.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Updates {
    pub(super) fn new<R: Runtime>(app: &AppHandle<R>, data: &Path) -> Self {
        let key = app.config().plugins.0.get("updater").map(|c| &c["pubkey"]);
        let supported = bundle_type() == Some(BundleType::Nsis)
            && key.and_then(|k| k.as_str()).is_some_and(|k| !k.is_empty());
        Self::with(supported, data)
    }

    fn with(supported: bool, data: &Path) -> Self {
        Self {
            supported,
            automatic: AtomicBool::new(false),
            running: tokio::sync::Mutex::default(),
            status: Mutex::new(if supported {
                Status::Idle
            } else {
                Status::Unsupported
            }),
            ready: Mutex::default(),
            copies: present(data),
        }
    }

    fn show<R: Runtime>(&self, app: &AppHandle<R>, status: Status) {
        *lock(&self.status) = status.clone();
        // Without a page there is nobody to tell.
        let _ = app.emit("update", status);
    }

    /// The installer closes every copy, and another one may be playing.
    fn alone(&self) -> bool {
        let Some(file) = &self.copies else {
            return false;
        };
        let _ = file.unlock();
        let alone = file.try_lock().is_ok();
        let _ = file.unlock();
        let _ = file.try_lock_shared();
        alone
    }
}

/// Marks this copy as open for as long as the file lives.
fn present(data: &Path) -> Option<File> {
    std::fs::create_dir_all(data).ok()?;
    let file = File::options()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(data.join("open.lock"))
        .ok()?;
    file.lock_shared().ok()?;
    Some(file)
}

fn reason(error: &Error) -> &'static str {
    match error {
        Error::Reqwest(e) if !e.is_decode() => "update_network",
        Error::Minisign(_)
        | Error::Base64(_)
        | Error::SignatureUtf8(_)
        | Error::SignedVersionMismatch { .. }
        | Error::MissingSignedVersion => "update_signature",
        _ => "update_manifest",
    }
}

async fn find<R: Runtime>(app: &AppHandle<R>) -> std::result::Result<Option<Update>, Error> {
    app.updater_builder()
        .timeout(Duration::from_secs(20))
        // The download has no limit in total, only between its parts.
        .configure_client(|client| {
            client
                .connect_timeout(Duration::from_secs(15))
                .read_timeout(Duration::from_secs(30))
        })
        .build()?
        .check()
        .await
}

/// Downloads while nothing is playing. A stream needs the connection more than the update.
async fn download(
    update: &Update,
    playing: &mut watch::Receiver<bool>,
    show: impl Fn(Status),
) -> std::result::Result<Vec<u8>, Error> {
    let version = &update.version;
    loop {
        if *playing.borrow_and_update() {
            show(Status::Waiting {
                version: version.clone(),
            });
            let _ = playing.wait_for(|playing| !playing).await;
        }
        let progress = |received, total| {
            show(Status::Downloading {
                version: version.clone(),
                received,
                total,
            });
        };
        progress(0, None);
        let (mut received, mut shown) = (0, 0);
        let transfer = update.download(
            |size, total| {
                received += size as u64;
                if received - shown >= total.unwrap_or(50_000_000) / 100 {
                    shown = received;
                    progress(received, total);
                }
            },
            || (),
        );
        tokio::select! {
            result = transfer => return result,
            Ok(_) = playing.wait_for(|playing| *playing) => {}
        }
    }
}

async fn check<R: Runtime>(app: &AppHandle<R>, mut playing: watch::Receiver<bool>) -> Status {
    let state = app.state::<Updates>();
    let current = || lock(&state.status).clone();
    // The page follows a check that is already running through its events.
    let Ok(_running) = state.running.try_lock() else {
        return current();
    };
    if !state.supported || lock(&state.ready).is_some() {
        return current();
    }
    state.show(app, Status::Checking);
    let result = async {
        let Some(update) = find(app).await? else {
            return Ok(Status::Current);
        };
        let bytes = download(&update, &mut playing, |status| state.show(app, status)).await?;
        let version = update.version.clone();
        *lock(&state.ready) = Some((update, bytes));
        Ok(Status::Ready { version })
    }
    .await;
    let status = result.unwrap_or_else(|error| Status::Failed {
        error: reason(&error),
    });
    state.show(app, status.clone());
    status
}

/// Runs the installer and ends this process. Returns only when that is not possible.
fn install<R: Runtime>(app: &AppHandle<R>, reopen: bool) -> &'static str {
    let state = app.state::<Updates>();
    if player::active() {
        return "update_playing";
    }
    if !state.alone() {
        return "update_copies";
    }
    let ready = lock(&state.ready);
    let Some((update, bytes)) = ready.as_ref() else {
        return "update_manifest";
    };
    let result = update.clone().restart_after_install(reopen).install(bytes);
    // The plugin hides the window before it starts the installer.
    for window in app.webview_windows().values() {
        let _ = window.show();
    }
    result.map_or_else(
        |error| match error {
            Error::Io(_) => "update_blocked",
            _ => reason(&error),
        },
        |()| "update_blocked",
    )
}

/// The window is closing. With automatic updates, the next start uses the new version.
pub(super) fn closing<R: Runtime>(app: &AppHandle<R>) {
    let state = app.state::<Updates>();
    if state.automatic.load(Ordering::Relaxed) && lock(&state.ready).is_some() {
        install(app, false);
    }
}

#[tauri::command]
pub(super) fn update_status(app: AppHandle) -> Status {
    lock(&app.state::<Updates>().status).clone()
}

#[tauri::command]
pub(super) async fn check_update(app: AppHandle) {
    check(&app, player::playing()).await;
}

#[tauri::command]
pub(super) async fn automatic_updates(app: AppHandle, enabled: bool) {
    app.state::<Updates>()
        .automatic
        .store(enabled, Ordering::Relaxed);
    if enabled {
        check(&app, player::playing()).await;
    }
}

#[tauri::command]
pub(super) async fn install_update(app: AppHandle) -> Result<()> {
    Err(install(&app, true))
}

/// The page cannot choose the address.
#[tauri::command]
pub(super) async fn open_releases() -> Result<()> {
    crate::catalog::open_page(concat!(env!("CARGO_PKG_REPOSITORY"), "/releases"))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use axum::{Router, body::Body, routing::get};
    use serde_json::{Value, json};
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering::SeqCst},
    };
    use tauri::{
        App, Listener,
        test::{MockRuntime, mock_builder, mock_context, noop_assets},
        utils::config::PluginConfig,
    };

    // Throwaway keys, with the file `test` signed for version 2.0.0 by `tauri signer sign`.
    const KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDYwMDkxODU5OTZFM0ZCQ0UKUldUTysrT1dXUmdKWUhtK3E0VXNXSG1PY0pOVXdzcW5SUzlRMGlIaHBqWmRnSlpXVmxDQ21PZCsK";
    const SIGNED: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUTysrT1dXUmdKWUpjM3cvQ3RpZmNqQmlqM3gvMDdkUFRITk9YTHpBRU55MEx1RDQ3U2grNXFHY09QSFhZanNGODNaNUw3Wk01TzVMMk9SVDFnWGNDMEFDZzFJR3drVXdrPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk3Mjc4NjI3CWZpbGU6cGF5bG9hZAl2ZXJzaW9uOjIuMC4wCkcxb2lwdER0RmR1ZDUrS3dtSnBhbWFmZ0hrNU83djl5VUFTMXRZRzJNYzhnZGZ3aGg1ZnM0d1pZNDkwNjZiZWU5bE5pRnVZNzRjN3B1bXVRcDM0S0NnPT0K";
    const OTHER_KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUSEh0RHcvM1JQSm1nMTZSb2ZDVXYwd2k1SVZZS3RhZnJIdTgyOTMzOTdBdFYvTFBzNG5TUUtTbFFSaTVxbjhzYUN2K0pmT1dRaGJRb0FzNURCOGZwRFF0ZVdaQ0M2MFFNPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk3Mjc4NjI3CWZpbGU6cGF5bG9hZAl2ZXJzaW9uOjIuMC4wClRRNExtanVGT09pajZDTDFIaXJhdnBNWmt2UUUyWlIvS0lIYld3U3k3aWRaK0x4aHhXYlVkb2RNWG4xS2FGODdSaW1jVytMa3JQVWcvWUdCK29ISUNnPT0K";

    struct Server {
        address: String,
        downloads: Arc<AtomicUsize>,
    }

    /// Serves a manifest for `version`. The first download never ends when `stuck`.
    async fn server(version: &str, signature: &str, body: &'static str, stuck: bool) -> Server {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let downloads = Arc::new(AtomicUsize::new(0));
        let manifest = json!({
            "version": version,
            "platforms": { "windows-x86_64": { "signature": signature, "url": format!("{address}/setup.exe") } }
        });
        let count = Arc::clone(&downloads);
        let routes = Router::new()
            .route("/latest.json", get(async move || manifest.to_string()))
            .route(
                "/setup.exe",
                get(async move || {
                    if count.fetch_add(1, SeqCst) == 0 && stuck {
                        let (writer, reader) = tokio::io::duplex(8);
                        std::mem::forget(writer);
                        return Body::from_stream(tokio_util::io::ReaderStream::new(reader));
                    }
                    Body::from(body)
                }),
            );
        tokio::spawn(async move { axum::serve(listener, routes).await.unwrap() });
        Server { address, downloads }
    }

    /// An installed copy of version 1.0.0.
    fn copy(address: &str, data: &Path) -> App<MockRuntime> {
        let mut context = mock_context(noop_assets());
        context.package_info_mut().version = "1.0.0".parse().unwrap();
        let updater = json!({
            "pubkey": KEY,
            "endpoints": [format!("{address}/latest.json")],
            "requireSignedVersion": true,
            "dangerousInsecureTransportProtocol": true
        });
        context.config_mut().plugins = PluginConfig([("updater".into(), updater)].into());
        let app = mock_builder()
            .plugin(tauri_plugin_updater::Builder::new().build())
            .build(context)
            .unwrap();
        app.manage(Updates::with(true, data));
        app
    }

    async fn outcome(version: &str, signature: &str, body: &'static str) -> (Status, bool) {
        let server = server(version, signature, body, false).await;
        let data = tempfile::tempdir().unwrap();
        let app = copy(&server.address, data.path());
        let (_playing, idle) = watch::channel(false);
        let status = check(app.handle(), idle).await;
        let ready = lock(&app.state::<Updates>().ready).is_some();
        (status, ready)
    }

    fn failed(error: &'static str) -> (Status, bool) {
        (Status::Failed { error }, false)
    }

    #[tokio::test]
    async fn a_newer_version_is_downloaded_once_and_waits() {
        let server = server("2.0.0", SIGNED, "test", false).await;
        let data = tempfile::tempdir().unwrap();
        let app = copy(&server.address, data.path());
        let events = Arc::new(Mutex::new(Vec::new()));
        let log = Arc::clone(&events);
        app.listen("update", move |event| {
            let value: Value = serde_json::from_str(event.payload()).unwrap();
            lock(&log).push(value["state"].as_str().unwrap().to_owned());
        });
        let (_playing, idle) = watch::channel(false);
        let ready = Status::Ready {
            version: "2.0.0".into(),
        };
        assert_eq!(check(app.handle(), idle.clone()).await, ready);
        assert_eq!(check(app.handle(), idle).await, ready);
        assert_eq!(server.downloads.load(SeqCst), 1);
        let events = lock(&events).clone();
        assert_eq!(events.first().unwrap(), "checking");
        assert!(events.contains(&"downloading".into()));
        assert_eq!(events.last().unwrap(), "ready");
    }

    #[tokio::test]
    async fn the_same_or_an_older_version_is_not_an_update() {
        for version in ["1.0.0", "0.9.0"] {
            let found = outcome(version, SIGNED, "test").await;
            assert_eq!(found, (Status::Current, false), "{version}");
        }
    }

    #[tokio::test]
    async fn only_the_publisher_can_provide_an_update() {
        let rejected = failed("update_signature");
        assert_eq!(outcome("2.0.0", SIGNED, "tampered").await, rejected);
        assert_eq!(outcome("2.0.0", OTHER_KEY, "test").await, rejected);
        assert_eq!(outcome("2.0.0", "", "test").await, rejected);
        // An old installer announced as a new version.
        assert_eq!(outcome("3.0.0", SIGNED, "test").await, rejected);
    }

    #[tokio::test]
    async fn failures_are_explained_and_can_be_repeated() {
        let data = tempfile::tempdir().unwrap();
        let free = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = format!("http://{}", free.local_addr().unwrap());
        drop(free);
        let app = copy(&address, data.path());
        let (_playing, idle) = watch::channel(false);
        for _ in 0..2 {
            let status = check(app.handle(), idle.clone()).await;
            assert_eq!((status, false), failed("update_network"));
        }
        assert_eq!(
            outcome("latest", SIGNED, "test").await,
            failed("update_manifest")
        );
    }

    #[tokio::test]
    async fn playback_stops_the_download_until_it_ends() {
        let server = server("2.0.0", SIGNED, "test", true).await;
        let data = tempfile::tempdir().unwrap();
        let app = copy(&server.address, data.path());
        let (playing, receiver) = watch::channel(true);
        let handle = app.handle().clone();
        let task = tokio::spawn(async move { check(&handle, receiver).await });
        let until = async |wanted: fn(&Status) -> bool| {
            while !wanted(&lock(&app.state::<Updates>().status)) {
                tokio::time::sleep(Duration::from_millis(5)).await;
            }
        };
        let waiting = |status: &Status| matches!(status, Status::Waiting { .. });
        until(waiting).await;
        assert_eq!(server.downloads.load(SeqCst), 0);

        playing.send_replace(false);
        until(|status| matches!(status, Status::Downloading { .. })).await;
        while server.downloads.load(SeqCst) == 0 {
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
        playing.send_replace(true);
        until(waiting).await;

        playing.send_replace(false);
        assert!(matches!(task.await.unwrap(), Status::Ready { .. }));
        assert_eq!(server.downloads.load(SeqCst), 2);
    }

    #[test]
    fn other_open_copies_are_noticed() {
        let data = tempfile::tempdir().unwrap();
        let first = Updates::with(true, data.path());
        assert!(first.alone());
        let second = Updates::with(true, data.path());
        assert!(!first.alone());
        assert!(!second.alone());
        drop(second);
        assert!(first.alone());
    }

    #[tokio::test]
    async fn a_copy_without_an_installer_never_checks() {
        let data = tempfile::tempdir().unwrap();
        let app = copy("http://127.0.0.1:1", data.path());
        let development = Updates::new(app.handle(), data.path());
        assert_eq!(*lock(&development.status), Status::Unsupported);
    }
}
