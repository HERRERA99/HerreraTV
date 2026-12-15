// SPDX-License-Identifier: GPL-3.0-or-later
pub(crate) mod streams;
use crate::{
    player,
    storage::{
        Account, Broadcast, Candidate, Entry, Facets, Listing, OnAir, Page, Scope, Shelf, Store,
        Target, Timetable,
    },
};
use htv_core::{
    guide,
    sources::{self, Source, Subscription, stremio},
};
use htv_player::Options;
use std::{
    collections::BTreeMap,
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::{State, WebviewWindow};
use tokio::sync::OnceCell;

type Result<T> = std::result::Result<T, &'static str>;
pub(super) struct Library {
    file: PathBuf,
    profile: Mutex<Option<Arc<Store>>>,
    db: OnceCell<Arc<Store>>,
    // Serialize catalog replacements and deletes, but let reads proceed during downloads.
    writer: Arc<Mutex<()>>,
    guide: Arc<Mutex<()>>,
}
impl Library {
    pub(super) fn new(file: PathBuf) -> Self {
        Self {
            file,
            profile: Mutex::default(),
            db: OnceCell::new(),
            writer: Arc::default(),
            guide: Arc::default(),
        }
    }
    /// The library, opened by the first caller away from the window thread. Upgrading a large
    /// one takes a while, and everyone else waits for it. A failure is not kept, so the next
    /// call tries again.
    pub(super) async fn store(&self) -> Result<Arc<Store>> {
        if let Some(store) = self.profile.lock().map_err(|_| "database")?.clone() {
            return Ok(store);
        }
        let open = || {
            let file = self.file.clone();
            background(move || Store::open(&file).map(Arc::new))
        };
        self.db.get_or_try_init(open).await.cloned()
    }
}

#[tauri::command]
pub(super) async fn select_profile(state: State<'_, Library>, profile: i32) -> Result<()> {
    let db = state.store().await?;
    let selected = background(move || db.for_profile(profile)).await?;
    *state.profile.lock().map_err(|_| "database")? = Some(Arc::new(selected));
    Ok(())
}

#[tauri::command]
pub(super) async fn list_titles(
    state: State<'_, Library>,
    items: serde_json::Value,
    safe: bool,
) -> Result<Vec<Entry>> {
    let db = state.store().await?;
    background(move || db.list_titles(&items.to_string(), safe)).await
}

#[tauri::command]
pub(super) async fn collections(
    state: State<'_, Library>,
    safe: bool,
) -> Result<Vec<serde_json::Value>> {
    let db = state.store().await?;
    background(move || db.collections(safe)).await
}

async fn background<T: Send + 'static>(
    work: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| "internal")?
}

#[tauri::command]
pub(super) async fn accounts(
    state: State<'_, Library>,
    selected: Option<i64>,
) -> Result<Vec<Account>> {
    let db = state.store().await?;
    background(move || db.initialize_accounts(selected)).await
}

#[tauri::command]
pub(super) async fn activate(
    state: State<'_, Library>,
    id: i64,
    active: bool,
) -> Result<Vec<Account>> {
    let db = state.store().await?;
    background(move || db.activate(id, active)).await
}

#[tauri::command]
pub(super) async fn inspect_addon(url: String) -> Result<stremio::Manifest> {
    background(move || stremio::inspect(&url)).await
}

#[tauri::command]
pub(super) async fn connect(
    state: State<'_, Library>,
    id: Option<i64>,
    name: String,
    source: Option<Source>,
) -> Result<Account> {
    let db = state.store().await?;
    let writer = Arc::clone(&state.writer);
    background(move || {
        let _guard = writer.try_lock().map_err(|_| "busy")?;
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 80 {
            return Err("invalid");
        }
        let source = match source {
            Some(s) => s,
            None => db.source(id.ok_or("invalid")?)?,
        };
        if source.kind == "stremio" {
            let manifest = stremio::inspect(&source.url)?;
            let items = stremio::catalog(&source.url, &manifest)?;
            return db.save_catalog(id, name, &source, &items, Some(&manifest.resources));
        }
        let catalog = sources::load(&source)?;
        let account = db.save(id, name, &source, &catalog.items)?;
        db.set_guide_url(account.id, catalog.guide.as_deref())?;
        Ok(account)
    })
    .await
}

#[tauri::command]
pub(super) async fn remove(state: State<'_, Library>, id: i64) -> Result<()> {
    let db = state.store().await?;
    let writer = Arc::clone(&state.writer);
    background(move || {
        let _guard = writer.try_lock().map_err(|_| "busy")?;
        db.remove(id)
    })
    .await
}

/// Subscription limits reported by the provider.
#[tauri::command]
pub(super) async fn subscription(state: State<'_, Library>, id: i64) -> Result<Subscription> {
    let db = state.store().await?;
    background(move || sources::subscription(&db.source(id)?)).await
}

#[tauri::command]
pub(super) async fn browse(
    state: State<'_, Library>,
    id: i64,
    mut listing: Listing,
) -> Result<Page> {
    let db = state.store().await?;
    listing.limit = listing.limit.clamp(1, 100);
    background(move || db.browse(id, &listing)).await
}

#[tauri::command]
pub(super) async fn facets(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    safe: bool,
) -> Result<Facets> {
    let db = state.store().await?;
    background(move || db.facets(id, &kind, safe)).await
}

#[tauri::command]
pub(super) async fn recommend(
    state: State<'_, Library>,
    id: i64,
    language: String,
    day: u64,
) -> Result<Vec<Shelf>> {
    let db = state.store().await?;
    background(move || db.recommend(id, &language, day)).await
}

#[tauri::command]
pub(super) async fn similar(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
) -> Result<Vec<Entry>> {
    let db = state.store().await?;
    background(move || db.similar(id, &kind, &media)).await
}

#[tauri::command]
pub(super) async fn variants(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
) -> Result<Vec<Entry>> {
    let db = state.store().await?;
    background(move || {
        let mut list = db.variants(id, &kind, &media)?;
        if id == 0 {
            // Add-on catalogs describe titles. Their links come from `addon_choices`.
            let addons = db.addons("")?;
            list.retain(|v| {
                let account = v.id.split(':').next().and_then(|n| n.parse().ok());
                account.is_none_or(|n| !addons.contains(&n))
            });
        }
        Ok(list)
    })
    .await
}

/// Download the programme guide. Only one import runs at a time. `wait` queues behind it, for a
/// correction that the running import does not know about.
#[tauri::command]
pub(super) async fn refresh_guide(state: State<'_, Library>, id: i64, wait: bool) -> Result<u32> {
    let db = state.store().await?;
    let busy = Arc::clone(&state.guide);
    background(move || {
        let _guard = if wait {
            busy.lock().map_err(|_| "busy")?
        } else {
            busy.try_lock().map_err(|_| "busy")?
        };
        let (source, url, channels) = db.guide_request(id)?;
        if channels.is_empty() {
            return Err("no_guide");
        }
        let guide = guide::load(&source, url.as_deref(), &channels, now())?;
        db.save_guide(id, &guide)
    })
    .await
}

#[tauri::command]
pub(super) async fn on_air(
    state: State<'_, Library>,
    id: i64,
    media: Vec<String>,
) -> Result<Vec<OnAir>> {
    let db = state.store().await?;
    background(move || db.on_air(id, &media)).await
}

/// Rows of the guide grid between two instants.
#[tauri::command]
pub(super) async fn timetable(
    state: State<'_, Library>,
    id: i64,
    media: Vec<String>,
    from: i64,
    to: i64,
) -> Result<Vec<Timetable>> {
    let db = state.store().await?;
    background(move || db.timetable(id, media, from, to)).await
}

/// Search the guide channels of the active sources.
#[tauri::command]
pub(super) async fn guide_channels(
    state: State<'_, Library>,
    query: String,
) -> Result<Vec<Candidate>> {
    let db = state.store().await?;
    background(move || db.guide_channels(&query)).await
}

/// Correct the guide of a channel. Without a target, go back to the automatic match.
#[tauri::command]
pub(super) async fn link_guide(
    state: State<'_, Library>,
    id: i64,
    media: String,
    target: Option<Target>,
) -> Result<bool> {
    let db = state.store().await?;
    background(move || db.link_guide(id, &media, target.as_ref())).await
}

/// Programmes of a channel. With `fetch`, asks an Xtream provider when none is stored.
#[tauri::command]
pub(super) async fn schedule(
    state: State<'_, Library>,
    id: i64,
    media: String,
    fetch: bool,
) -> Result<Vec<Broadcast>> {
    let db = state.store().await?;
    background(move || {
        let stored = db.schedule(id, &media)?;
        // The short listing belongs to the match that the viewer replaced.
        let fetch = fetch && !db.corrected(id, &media)?;
        let (id, media) = db.provider(id, "live", &media, None)?;
        let current = stored.first().is_some_and(|p| p.start <= now());
        if fetch
            && !current
            && let Some(channel) = db.unlisted(id, &media)?
        {
            let source = db.source(id)?;
            if source.kind == "xtream" {
                let programmes = guide::short(&source, &media, &channel)?;
                if !programmes.is_empty() {
                    db.save_short_guide(id, &media, &channel, &programmes)?;
                    return db.schedule(id, &media);
                }
            }
        }
        Ok(stored)
    })
    .await
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() as i64)
}

#[tauri::command]
pub(super) async fn category_rows(
    state: State<'_, Library>,
    id: i64,
    groups: Vec<(String, String)>,
    safe: bool,
) -> Result<Vec<Vec<Entry>>> {
    let db = state.store().await?;
    background(move || db.category_rows(id, &groups, safe)).await
}

#[derive(serde::Serialize)]
pub(super) struct Title {
    stremio: bool,
    item: Entry,
    episodes: Vec<Entry>,
}

#[tauri::command]
pub(super) async fn title_info(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
    refresh: bool,
) -> Result<Title> {
    if !matches!(kind.as_str(), "movie" | "series") {
        return Err("invalid");
    }
    let db = state.store().await?;
    let writer = Arc::clone(&state.writer);
    background(move || {
        if refresh {
            let mut failed = None;
            let mut loaded = false;
            for (provider, raw) in db.providers(id, &kind, &media)? {
                let load = || {
                    let source = db.source(provider)?;
                    let (fields, items) = match source.kind.as_str() {
                        "xtream" => sources::details(&source, &kind, &raw)?,
                        "stremio" => {
                            let mut result = Err("invalid_addon");
                            let mut addons = db.addons("meta")?;
                            addons.sort_by_key(|id| *id != provider);
                            for addon in addons {
                                result = stremio::details(&db.source(addon)?.url, &kind, &raw);
                                if result.is_ok() {
                                    break;
                                }
                            }
                            result?
                        }
                        _ => return Ok(()),
                    };
                    let _guard = writer.lock().map_err(|_| "database")?;
                    let current = db.source(provider)?;
                    if source.url != current.url
                        || source.kind != current.kind
                        || source.username != current.username
                        || source.password != current.password
                    {
                        return Err("not_found");
                    }
                    db.save_details(provider, &kind, &raw, fields, &items)
                };
                match load() {
                    Ok(()) => loaded = true,
                    Err(error) => failed = Some(error),
                }
            }
            if !loaded && let Some(error) = failed {
                return Err(error);
            }
        }
        let item = db.title(id, &kind, &media)?;
        let episodes = if kind == "series" {
            db.episodes(id, &media)?
        } else {
            Vec::new()
        };
        let (provider, _) = db.provider(id, &kind, &media, None)?;
        let stremio = db.source(provider)?.kind == "stremio";
        let mut item = item;
        if !item.metadata.contains_key("imdb")
            && item.sources > 1
            && let Some(imdb) = db
                .variants(id, &kind, &media)?
                .into_iter()
                .find_map(|v| v.metadata.get("imdb").cloned())
        {
            item.metadata.insert("imdb".into(), imdb);
        }
        Ok(Title {
            item,
            episodes,
            stremio,
        })
    })
    .await
}

#[tauri::command]
pub(super) async fn favorite(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
    value: bool,
) -> Result<()> {
    let db = state.store().await?;
    background(move || db.favorite(id, &kind, &media, value)).await
}

#[tauri::command]
pub(super) async fn progress(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
    position: f64,
    duration: f64,
) -> Result<()> {
    let db = state.store().await?;
    background(move || db.progress(id, &kind, &media, position, duration)).await
}

#[tauri::command]
pub(super) async fn watched(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
    season: Option<u32>,
    value: bool,
) -> Result<()> {
    let db = state.store().await?;
    background(move || db.watched(id, &kind, &media, season, value)).await
}

#[tauri::command]
pub(super) async fn dismiss(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
) -> Result<()> {
    let db = state.store().await?;
    background(move || db.dismiss(id, &kind, &media)).await
}

#[tauri::command]
pub(super) async fn clear_history(state: State<'_, Library>, id: i64, scope: Scope) -> Result<u32> {
    let db = state.store().await?;
    background(move || db.clear_history(id, &scope)).await
}

/// Remember the languages the player found in a file.
#[tauri::command]
pub(super) async fn save_tracks(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
    audio: String,
    subtitles: String,
    variant: Option<String>,
) -> Result<()> {
    let db = state.store().await?;
    background(move || {
        let (id, media) = db.provider(id, &kind, &media, variant.as_deref())?;
        db.save_tracks(id, &kind, &media, &audio, &subtitles, BTreeMap::new())
    })
    .await
}

fn addon_stream(db: &Store, provider: i64, video_type: &str, raw: &str) -> Result<String> {
    let mut providers = db.addons("stream")?;
    providers.sort_by_key(|id| *id != provider);
    let mut failure = "unsupported_stream";
    for addon in providers {
        if let Ok(source) = db.source(addon) {
            match stremio::stream(&source.url, video_type, raw) {
                Ok(url) => return Ok(url),
                Err(error) => failure = error,
            }
        }
    }
    Err(failure)
}

/// Read the languages and format of a film or an episode without playing it.
#[tauri::command]
pub(super) async fn probe(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
) -> Result<()> {
    if !matches!(kind.as_str(), "movie" | "episode") {
        return Err("invalid");
    }
    let db = state.store().await?;
    background(move || {
        let (id, media) = db.provider(id, &kind, &media, None)?;
        let urls = if db.source(id)?.kind == "stremio" {
            vec![addon_stream(
                &db,
                id,
                if kind == "episode" { "series" } else { "movie" },
                &media,
            )?]
        } else {
            db.urls(id, &kind, &[&media])?
        };
        let found = htv_player::probe(urls.first().ok_or("not_found")?)?;
        let audio = found.audio.join(",");
        let subtitles = found.subtitles.join(",");
        db.save_tracks(id, &kind, &media, &audio, &subtitles, found.fields)
    })
    .await
}

/// Open a public page about a title in the default browser. The address is built here from
/// validated identifiers, so the page cannot open anything else.
#[tauri::command]
pub(super) async fn open_link(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
    site: String,
) -> Result<()> {
    let db = state.store().await?;
    background(move || {
        let item = db.title(id, &kind, &media)?;
        open_page(&link(&kind, &site, &item.metadata)?)
    })
    .await
}

/// Opens an address in the default browser.
#[allow(unsafe_code)]
pub(crate) fn open_page(address: &str) -> Result<()> {
    use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
    let url: Vec<u16> = address.encode_utf16().chain([0]).collect();
    // SAFETY: both strings are terminated and outlive the call.
    let result = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            windows_sys::w!("open"),
            url.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            SW_SHOWNORMAL,
        )
    };
    // Values up to 32 are error codes.
    if result as isize > 32 {
        Ok(())
    } else {
        Err("browser")
    }
}

fn link(kind: &str, site: &str, metadata: &BTreeMap<String, String>) -> Result<String> {
    let field = |key: &str| metadata.get(key).map(String::as_str).unwrap_or_default();
    let digits = |s: &str| (1..=12).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit());
    let (imdb, tmdb, trailer) = (field("imdb"), field("tmdb"), field("trailer"));
    match site {
        "imdb" if imdb.strip_prefix("tt").is_some_and(digits) => {
            Ok(format!("https://www.imdb.com/title/{imdb}/"))
        }
        "tmdb" if digits(tmdb) => {
            let section = if kind == "movie" { "movie" } else { "tv" };
            Ok(format!(
                "https://www.themoviedb.org/{section}/{tmdb}?language=es-ES"
            ))
        }
        "trailer"
            if trailer.len() == 11
                && trailer
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_')) =>
        {
            Ok(format!("https://www.youtube.com/watch?v={trailer}"))
        }
        _ => Err("not_found"),
    }
}

#[derive(serde::Deserialize)]
pub(super) struct Request {
    id: i64,
    kind: String,
    media: String,
    variant: Option<String>,
    stream: Option<u32>,
    session: u32,
    start: f64,
    volume: f64,
    muted: bool,
    /// Change to another source of the channel when one fails.
    auto: bool,
    /// Preferred languages, separated by commas.
    audio: String,
    subtitles: String,
}

/// Start playback. Returns the interchangeable sources of a channel, the chosen one first.
#[tauri::command]
pub(super) async fn play(
    window: WebviewWindow,
    state: State<'_, Library>,
    request: Request,
) -> Result<Vec<Entry>> {
    let Request {
        id, kind, media, ..
    } = request;
    if !matches!(kind.as_str(), "movie" | "episode" | "live") {
        return Err("invalid");
    }
    let db = state.store().await?;
    let live = kind == "live";
    let cancel = player::reserve(request.session)?;
    let choice = request.variant.clone();
    let (sources, mut urls, external_subtitles, torrent) = background(move || {
        if live && id == 0 {
            let (items, urls) = db.live_sources(&media)?;
            return Ok((items, urls, Vec::new(), None));
        }
        if live {
            let sources = db.variants(id, &kind, &media)?;
            let ids = sources.iter().map(|s| s.id.as_str()).collect::<Vec<_>>();
            let urls = db.urls(id, &kind, &ids)?;
            return Ok((sources, urls, Vec::new(), None));
        }
        let (provider, raw) = db.provider(id, &kind, &media, choice.as_deref())?;
        let video_type = if kind == "episode" { "series" } else { "movie" };
        let (raw, location) = if let Some(key) = request.stream {
            streams::resolve(key, &kind, &media, &db.addons("stream")?)?
        } else if db.source(provider)?.kind == "stremio" {
            let url = addon_stream(&db, provider, video_type, &raw)?;
            (raw, stremio::Location::Direct(url))
        } else {
            streams::settle(provider)?;
            return Ok((
                Vec::new(),
                db.urls(provider, &kind, &[&raw])?,
                Vec::new(),
                None,
            ));
        };
        let (urls, torrent) = match location {
            stremio::Location::Direct(url) => (vec![url], None),
            stremio::Location::Torrent(magnet, file) => (Vec::new(), Some((magnet, file))),
        };
        let mut tracks = Vec::new();
        for addon in db.addons("subtitles")? {
            if let Ok(source) = db.source(addon)
                && let Ok(subs) = stremio::subtitles(&source.url, video_type, &raw)
            {
                tracks.extend(subs);
            }
        }
        Ok((Vec::new(), urls, tracks, torrent))
    })
    .await?;
    let guard = cancel.clone().drop_guard();
    let p2p = torrent.is_some();
    if let Some((magnet, file)) = torrent {
        urls.push(crate::torrent::open(magnet, file, cancel).await?);
    }
    let options = Options {
        p2p,
        live,
        start: request.start,
        volume: request.volume,
        muted: request.muted,
        auto: request.auto,
        audio: request.audio,
        subtitles: request.subtitles,
        external_subtitles,
    };
    player::open(&window, request.session, urls, options)?;
    guard.disarm();
    Ok(sources)
}

// Windows common dialog only grants a path for a user-selected playlist.
#[tauri::command]
#[allow(unsafe_code)]
pub(super) async fn pick_playlist(window: WebviewWindow) -> Result<Option<String>> {
    use windows_sys::Win32::UI::Controls::Dialogs::*;
    let owner = window.hwnd().map_err(|_| "window")?.0 as isize;
    background(move || {
        let mut path = vec![0u16; 32768];
        let mut dialog = OPENFILENAMEW {
            lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
            hwndOwner: owner as _,
            lpstrFilter: windows_sys::w!("Listas M3U y M3U8\0*.m3u;*.m3u8\0"),
            lpstrFile: path.as_mut_ptr(),
            nMaxFile: path.len() as u32,
            Flags: OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR | OFN_EXPLORER,
            ..Default::default()
        };
        // SAFETY: the UTF-16 output buffer and filter outlive the modal call.
        if unsafe { GetOpenFileNameW(&mut dialog) } == 0 {
            // SAFETY: read the thread-local result immediately after the common dialog.
            return if unsafe { CommDlgExtendedError() } == 0 {
                Ok(None)
            } else {
                Err("file")
            };
        }
        let end = path.iter().position(|v| *v == 0).ok_or("file")?;
        String::from_utf16(&path[..end])
            .map(Some)
            .map_err(|_| "file")
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_library_that_fails_to_open_can_be_retried() {
        let folder = std::env::temp_dir().join(format!("herreratv-retry-{}", std::process::id()));
        std::fs::create_dir_all(&folder).expect("folder");
        let file = folder.join("library.sqlite3");
        // A folder where the database should be is a failure that can go away.
        std::fs::create_dir(&file).expect("obstacle");
        let library = Library::new(file.clone());
        tauri::async_runtime::block_on(async {
            assert!(library.store().await.is_err());
            std::fs::remove_dir(&file).expect("obstacle removed");
            let first = library.store().await.expect("opened");
            let second = library.store().await.expect("opened");
            assert!(Arc::ptr_eq(&first, &second));
        });
        drop(library);
        let _ = std::fs::remove_dir_all(&folder);
    }

    #[test]
    fn links_only_reach_known_sites() {
        let data = |key: &str, value: &str| BTreeMap::from([(key.to_owned(), value.to_owned())]);
        assert_eq!(
            link("movie", "imdb", &data("imdb", "tt0133093")),
            Ok("https://www.imdb.com/title/tt0133093/".into())
        );
        assert!(link("series", "tmdb", &data("tmdb", "1399")).is_ok_and(|u| u.contains("/tv/")));
        assert!(link("movie", "trailer", &data("trailer", "aqz-KE-bpKQ")).is_ok());
        for (site, value) in [
            ("imdb", "tt01/../../x"),
            ("tmdb", "12?x=1"),
            ("trailer", "https://a.b"),
            ("other", "1"),
        ] {
            assert!(link("movie", site, &data(site, value)).is_err());
        }
    }
}
