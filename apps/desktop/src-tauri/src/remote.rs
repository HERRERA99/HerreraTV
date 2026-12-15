// SPDX-License-Identifier: GPL-3.0-or-later
//! Optional remote for a phone on the local network. See ADR-0010.
//!
//! The listener exists only while the viewer keeps the feature on. A phone pairs once with a
//! short code and then holds a random key, kept in memory until it is revoked, the feature is
//! turned off or the application closes. A key reads what is playing and sends the commands
//! below. Library searches return display labels and temporary selection tokens.
use axum::{
    Router,
    body::{Body, Bytes},
    extract::{DefaultBodyLimit, Request, State as Shared},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use ring::{
    digest::{SHA256, digest},
    rand::{SecureRandom, SystemRandom},
};
use serde::{Deserialize, Serialize};
use std::{
    net::{Ipv4Addr, SocketAddr, UdpSocket},
    sync::{Arc, Mutex, MutexGuard},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, State};
use tokio::net::TcpListener;
use tokio_util::sync::CancellationToken;

type Result<T> = std::result::Result<T, &'static str>;

/// Easy to type when the code cannot be scanned. Another one is used when it is taken.
const PORT: u16 = 8790;
const CODE_LIFE: Duration = Duration::from_secs(120);
/// Wrong codes allowed before the current one stops working.
const ATTEMPTS: u8 = 5;
/// The largest request is a command.
const BODY: usize = 512;
/// Main actions of a screen the phone shows, and the longest label.
const ACTIONS: usize = 4;
const LABEL: usize = 48;
/// The longest text the phone can write into a field of the desktop.
const TEXT: usize = 200;

/// What the page is playing, as far as a remote needs to know.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Playing {
    title: String,
    caption: String,
    live: bool,
    /// State of the player, such as `playing` or `paused`.
    state: String,
    position: f64,
    duration: f64,
    volume: f64,
    muted: bool,
    can_seek: bool,
    can_next: bool,
    can_back: bool,
    #[serde(default)]
    fullscreen: bool,
    /// Labels of the sources the player can switch to, and the one playing.
    #[serde(default)]
    sources: Vec<String>,
    #[serde(default)]
    source: usize,
    #[serde(default)]
    audio: Vec<Choice>,
    #[serde(default)]
    subtitles: Vec<Choice>,
}

/// What the current screen offers besides moving around it.
#[derive(Clone, Default, Serialize, Deserialize)]
pub(super) struct Screen {
    /// Labels of its main actions, such as «Reproducir», in the order the phone shows them.
    #[serde(default)]
    actions: Vec<String>,
    /// The text field that has the focus, which the phone can write into.
    #[serde(default)]
    field: Option<Field>,
}

/// A text field of the desktop, such as the search box.
#[derive(Clone, Default, Serialize, Deserialize)]
pub(super) struct Field {
    label: String,
    value: String,
}

/// Cut a text to its first `limit` characters.
fn cut(text: &mut String, limit: usize) {
    if let Some((end, _)) = text.char_indices().nth(limit) {
        text.truncate(end);
    }
}

impl Screen {
    /// Keep what a phone can show: a few short labels.
    fn trim(mut self) -> Self {
        self.actions.truncate(ACTIONS);
        for label in &mut self.actions {
            cut(label, LABEL);
        }
        if let Some(field) = &mut self.field {
            cut(&mut field.label, LABEL);
            cut(&mut field.value, TEXT);
        }
        self
    }
}

/// An audio or subtitle track.
#[derive(Clone, Serialize, Deserialize)]
pub(super) struct Choice {
    id: i64,
    label: String,
    selected: bool,
}

#[derive(Deserialize)]
struct Command {
    action: String,
    value: Option<f64>,
    #[serde(default)]
    text: Option<String>,
}

/// Message to the page.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum Notice {
    /// A phone paired or the code stopped working.
    Changed,
    Browse {
        request: u32,
        kind: String,
        query: String,
        token: String,
        offset: u32,
    },
    Command {
        action: &'static str,
        value: Option<f64>,
    },
    /// The whole text of the focused field, as the phone keyboard leaves it.
    Text { text: String },
}

/// Accept only what the player offers right now.
fn check(command: &Command, playing: &Playing) -> std::result::Result<Notice, StatusCode> {
    let ready = matches!(playing.state.as_str(), "playing" | "paused");
    let value = command.value;
    let within = |from: f64, to: f64| value.is_some_and(|n| (from..=to).contains(&n));
    let (action, valid, available) = match command.action.as_str() {
        "play" => ("play", value.is_none(), ready),
        "pause" => ("pause", value.is_none(), ready),
        "mute" => ("mute", value == Some(0.) || value == Some(1.), true),
        "volume" => ("volume", within(0., 100.), true),
        "seek" => ("seek", within(0., f64::from(u32::MAX)), playing.can_seek),
        "jump" => ("jump", within(-600., 600.), playing.can_seek),
        "next" => ("next", value.is_none(), playing.can_next),
        "previous" => ("previous", value.is_none(), playing.can_back),
        "fullscreen" => ("fullscreen", value.is_none(), true),
        "source" => (
            "source",
            value.is_some_and(|n| n.fract() == 0.) && within(0., 999.),
            value.is_some_and(|n| (n as usize) < playing.sources.len())
                && playing.sources.len() > 1,
        ),
        "audio" => ("audio", track(value), offered(&playing.audio, value)),
        // -1 turns them off.
        "subtitles" => (
            "subtitles",
            track(value),
            value == Some(-1.) && !playing.subtitles.is_empty()
                || offered(&playing.subtitles, value),
        ),
        _ => return Err(StatusCode::BAD_REQUEST),
    };
    if !valid {
        Err(StatusCode::BAD_REQUEST)
    } else if !available {
        Err(StatusCode::CONFLICT)
    } else {
        Ok(Notice::Command { action, value })
    }
}

fn track(value: Option<f64>) -> bool {
    value.is_some_and(|n| n.fract() == 0. && (-1. ..=1e6).contains(&n))
}

fn offered(list: &[Choice], value: Option<f64>) -> bool {
    value.is_some_and(|n| list.iter().any(|c| c.id as f64 == n))
}

/// Arrows, OK and back, like a TV remote: 0 up, 1 down, 2 left, 3 right, 4 OK, 5 back. They
/// move around any screen, so they do not depend on what is playing.
fn steer(command: &Command) -> std::result::Result<Notice, StatusCode> {
    match command.value {
        Some(n) if n.fract() == 0. && (0. ..=5.).contains(&n) => Ok(Notice::Command {
            action: "navigate",
            value: Some(n),
        }),
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

/// Press one of the main actions of the screen, by its position.
fn act(command: &Command, screen: &Screen) -> std::result::Result<Notice, StatusCode> {
    match command.value {
        Some(n) if n.fract() == 0. && n >= 0. => {
            if (n as usize) < screen.actions.len() {
                Ok(Notice::Command {
                    action: "act",
                    value: Some(n),
                })
            } else {
                Err(StatusCode::CONFLICT)
            }
        }
        _ => Err(StatusCode::BAD_REQUEST),
    }
}

/// Replace the text of the focused field.
fn write(command: &Command, screen: &Screen) -> std::result::Result<Notice, StatusCode> {
    let Some(text) = &command.text else {
        return Err(StatusCode::BAD_REQUEST);
    };
    if text.chars().count() > TEXT {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    if screen.field.is_none() {
        return Err(StatusCode::CONFLICT);
    }
    // One line, as in the fields of the desktop.
    let text = text
        .chars()
        .map(|c| if c.is_control() { ' ' } else { c })
        .collect();
    Ok(Notice::Text { text })
}

struct Code {
    digits: String,
    deadline: Instant,
    /// The same moment in Unix seconds, for the page.
    expires: i64,
    left: u8,
}

struct Phone {
    id: u32,
    name: &'static str,
    paired: i64,
    /// Digest of the key. The key itself stays on the phone.
    key: [u8; 32],
}

struct Server {
    address: SocketAddr,
    stop: CancellationToken,
}

#[derive(Default)]
struct Inner {
    server: Option<Server>,
    code: Option<Code>,
    phones: Vec<Phone>,
    serial: u32,
    request: u32,
    pending: std::collections::HashMap<u32, tokio::sync::oneshot::Sender<Reply>>,
    playing: Option<Playing>,
    screen: Screen,
}

impl Inner {
    fn code(&mut self) -> Option<&mut Code> {
        self.code.take_if(|c| c.deadline <= Instant::now());
        self.code.as_mut()
    }

    fn renew(&mut self) -> Result<()> {
        let mut bytes = [0u8; 8];
        random(&mut bytes)?;
        self.code = Some(Code {
            digits: format!("{:06}", u64::from_le_bytes(bytes) % 1_000_000),
            deadline: Instant::now() + CODE_LIFE,
            expires: now() + CODE_LIFE.as_secs() as i64,
            left: ATTEMPTS,
        });
        Ok(())
    }

    /// Exchange the code for a key. A code works once.
    fn pair(&mut self, digits: &str, name: &'static str) -> std::result::Result<String, Refusal> {
        let code = self.code().ok_or(Refusal::Expired)?;
        if code.digits != digits {
            code.left -= 1;
            if code.left == 0 {
                self.code = None;
                return Err(Refusal::Expired);
            }
            return Err(Refusal::Wrong);
        }
        let mut bytes = [0u8; 32];
        random(&mut bytes).map_err(|_| Refusal::Expired)?;
        let key = bytes.iter().map(|b| format!("{b:02x}")).collect::<String>();
        self.code = None;
        self.serial += 1;
        self.phones.push(Phone {
            id: self.serial,
            name,
            paired: now(),
            key: hash(&key),
        });
        Ok(key)
    }

    fn knows(&self, headers: &HeaderMap) -> bool {
        headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .map(hash)
            .is_some_and(|key| self.phones.iter().any(|p| p.key == key))
    }
}

#[derive(Debug, PartialEq)]
enum Refusal {
    Wrong,
    Expired,
}

fn random(bytes: &mut [u8]) -> Result<()> {
    SystemRandom::new().fill(bytes).map_err(|_| "internal")
}

fn hash(key: &str) -> [u8; 32] {
    let mut out = [0u8; 32];
    out.copy_from_slice(digest(&SHA256, key.as_bytes()).as_ref());
    out
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() as i64)
}

/// A name to recognize the phone by. Nothing else of the user agent is kept.
fn device(headers: &HeaderMap) -> &'static str {
    let agent = headers
        .get(header::USER_AGENT)
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    ["iPhone", "iPad", "Android"]
        .into_iter()
        .find(|name| agent.contains(name))
        .unwrap_or("Navegador")
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub(super) struct Network {
    pub(super) address: Ipv4Addr,
    name: String,
}

/// Addresses a phone could reach, the one with the default route first.
pub(super) fn networks() -> Vec<Network> {
    // Choosing a route sends nothing.
    let route = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0))
        .and_then(|s| s.connect((Ipv4Addr::new(192, 0, 2, 1), 9)).map(|()| s))
        .and_then(|s| s.local_addr())
        .map(|a| a.ip());
    let mut list: Vec<Network> = if_addrs::get_if_addrs()
        .unwrap_or_default()
        .into_iter()
        .filter_map(|i| match i.ip() {
            std::net::IpAddr::V4(address) if address.is_private() => Some(Network {
                address,
                name: i.name,
            }),
            _ => None,
        })
        .collect();
    list.sort_by_key(|n| route.as_ref().ok() != Some(&n.address.into()));
    // Lets a developer try the remote without opening a port to the network.
    #[cfg(debug_assertions)]
    list.push(Network {
        address: Ipv4Addr::LOCALHOST,
        name: "Solo este equipo".into(),
    });
    list
}

#[derive(Serialize)]
struct Invitation {
    digits: String,
    expires: i64,
    /// Modules per side of the QR code, and its dark modules as an SVG path.
    size: usize,
    path: String,
}

#[derive(Serialize)]
struct Paired {
    id: u32,
    name: &'static str,
    paired: i64,
}

#[derive(Serialize)]
pub(super) struct Status {
    /// Where the phone finds the remote, or nothing while it is off.
    address: Option<SocketAddr>,
    networks: Vec<Network>,
    code: Option<Invitation>,
    phones: Vec<Paired>,
}

fn draw(text: &str) -> Option<(usize, String)> {
    let code = qrcode::QrCode::new(text).ok()?;
    let size = code.width();
    let path = code
        .to_colors()
        .iter()
        .enumerate()
        .filter(|(_, c)| **c == qrcode::Color::Dark)
        .map(|(i, _)| format!("M{} {}h1v1h-1z", i % size, i / size))
        .collect();
    Some((size, path))
}

type Notify = Arc<dyn Fn(Notice) + Send + Sync>;

#[derive(Clone)]
pub(super) struct Remote {
    inner: Arc<Mutex<Inner>>,
    notify: Notify,
}

impl Remote {
    pub(super) fn new(app: AppHandle) -> Self {
        Self::with(Arc::new(move |notice| {
            let _ = app.emit_to("main", "remote", notice);
        }))
    }

    fn with(notify: Notify) -> Self {
        Self {
            inner: Arc::default(),
            notify,
        }
    }

    fn lock(&self) -> MutexGuard<'_, Inner> {
        // Every change leaves the state complete, so a panic elsewhere does not spoil it.
        self.inner
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    async fn start(&self, address: Ipv4Addr) -> Result<()> {
        self.stop();
        let listener = match TcpListener::bind((address, PORT)).await {
            Ok(listener) => listener,
            Err(_) => TcpListener::bind((address, 0))
                .await
                .map_err(|_| "remote")?,
        };
        let address = listener.local_addr().map_err(|_| "remote")?;
        let stop = CancellationToken::new();
        let app = self.router(address);
        let signal = stop.clone().cancelled_owned();
        {
            let mut inner = self.lock();
            // Another call may have started one while this waited for the port.
            if let Some(old) = inner.server.replace(Server { address, stop }) {
                old.stop.cancel();
            }
            inner.renew()?;
        }
        tauri::async_runtime::spawn(async move {
            let _ = axum::serve(listener, app)
                .with_graceful_shutdown(signal)
                .await;
        });
        Ok(())
    }

    /// Close the port and forget every phone.
    pub(super) fn stop(&self) {
        let mut inner = self.lock();
        if let Some(server) = inner.server.take() {
            server.stop.cancel();
        }
        inner.code = None;
        inner.phones.clear();
        inner.pending.clear();
    }

    fn status(&self) -> Status {
        let networks = networks();
        let mut inner = self.lock();
        let address = inner.server.as_ref().map(|s| s.address);
        let code = address.and_then(|address| {
            let code = inner.code()?;
            // The code travels in the fragment, which browsers never send.
            let (size, path) = draw(&format!("http://{address}/#{}", code.digits))?;
            Some(Invitation {
                digits: code.digits.clone(),
                expires: code.expires,
                size,
                path,
            })
        });
        Status {
            address,
            networks,
            code,
            phones: inner
                .phones
                .iter()
                .map(|p| Paired {
                    id: p.id,
                    name: p.name,
                    paired: p.paired,
                })
                .collect(),
        }
    }

    fn router(&self, address: SocketAddr) -> Router {
        let page = |kind: &'static str, body: &'static str| {
            get(move || async move { ([(header::CONTENT_TYPE, kind)], body) })
        };
        Router::new()
            .route(
                "/",
                page(
                    "text/html; charset=utf-8",
                    include_str!("remote/index.html"),
                ),
            )
            .route(
                "/remote.css",
                page("text/css; charset=utf-8", include_str!("remote/remote.css")),
            )
            .route(
                "/remote.js",
                page(
                    "text/javascript; charset=utf-8",
                    include_str!("remote/remote.js"),
                ),
            )
            .route(
                "/logo.svg",
                page("image/svg+xml", include_str!("../../../../assets/logo.svg")),
            )
            .route("/pair", post(pair))
            .route("/browse", post(browse))
            .route("/state", get(state))
            .route("/command", post(command))
            .layer(DefaultBodyLimit::max(BODY))
            .layer(middleware::from_fn(move |request, next| {
                guard(address, request, next)
            }))
            .with_state(self.clone())
    }
}

/// Accept only requests for this address, from the page served here. Another site cannot
/// reach the remote through the phone's browser, not even by pointing its name at this port.
fn trusted(address: SocketAddr, method: &Method, headers: &HeaderMap) -> bool {
    let host = address.to_string();
    let origin = headers.get(header::ORIGIN);
    headers.get(header::HOST).is_some_and(|v| *v == host)
        && origin.is_none_or(|v| *v == format!("http://{host}"))
        // Browsers send the origin with every change.
        && (method == Method::GET || origin.is_some())
}

async fn guard(address: SocketAddr, request: Request, next: Next) -> Response {
    let mut response = if trusted(address, request.method(), request.headers()) {
        next.run(request).await
    } else {
        StatusCode::FORBIDDEN.into_response()
    };
    for (name, value) in [
        (
            header::CONTENT_SECURITY_POLICY,
            "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; \
             connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        ),
        (header::CACHE_CONTROL, "no-store"),
        (header::REFERRER_POLICY, "no-referrer"),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
    ] {
        response
            .headers_mut()
            .insert(name, HeaderValue::from_static(value));
    }
    response
}

fn json(status: StatusCode, value: &impl Serialize) -> Response {
    match serde_json::to_string(value) {
        Ok(text) => (
            status,
            [(header::CONTENT_TYPE, "application/json")],
            Body::from(text),
        )
            .into_response(),
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}

#[derive(Deserialize)]
struct Attempt {
    code: String,
}

async fn pair(Shared(remote): Shared<Remote>, headers: HeaderMap, body: Bytes) -> Response {
    let Ok(attempt) = serde_json::from_slice::<Attempt>(&body) else {
        return StatusCode::BAD_REQUEST.into_response();
    };
    let result = remote.lock().pair(&attempt.code, device(&headers));
    match result {
        Ok(key) => {
            (remote.notify)(Notice::Changed);
            json(StatusCode::OK, &serde_json::json!({ "key": key }))
        }
        Err(Refusal::Wrong) => json(StatusCode::FORBIDDEN, &serde_json::json!("wrong")),
        Err(Refusal::Expired) => {
            (remote.notify)(Notice::Changed);
            json(StatusCode::FORBIDDEN, &serde_json::json!("expired"))
        }
    }
}

#[derive(Deserialize)]
struct BrowseRequest {
    kind: String,
    #[serde(default)]
    query: String,
    #[serde(default)]
    token: String,
    #[serde(default)]
    offset: u32,
}

#[derive(Deserialize, Serialize)]
pub(super) struct ResultRow {
    token: String,
    label: String,
    series: bool,
}

type Reply = Option<Vec<ResultRow>>;
#[tauri::command]
pub(super) fn remote_results(remote: State<'_, Remote>, request: u32, rows: Reply) {
    if let Some(reply) = remote.lock().pending.remove(&request) {
        let _ = reply.send(rows);
    }
}

async fn browse(Shared(remote): Shared<Remote>, headers: HeaderMap, body: Bytes) -> Response {
    let (send, receive) = tokio::sync::oneshot::channel();
    let (request, input) = {
        let mut inner = remote.lock();
        if !inner.knows(&headers) {
            return StatusCode::UNAUTHORIZED.into_response();
        }
        inner.pending.retain(|_, tx| !tx.is_closed());
        if inner.pending.len() >= 8 {
            return StatusCode::TOO_MANY_REQUESTS.into_response();
        }
        let Ok(input) = serde_json::from_slice::<BrowseRequest>(&body) else {
            return StatusCode::BAD_REQUEST.into_response();
        };
        if !matches!(
            input.kind.as_str(),
            "live" | "movie" | "series" | "episodes" | "open"
        ) || input.query.len() > 240
            || input.token.len() > 64
            || input.offset > 1_000_000
        {
            return StatusCode::BAD_REQUEST.into_response();
        }
        inner.request = inner.request.wrapping_add(1);
        let request = inner.request;
        inner.pending.insert(request, send);
        (request, input)
    };

    (remote.notify)(Notice::Browse {
        request,
        kind: input.kind,
        query: input.query,
        token: input.token,
        offset: input.offset,
    });
    let result = tokio::time::timeout(Duration::from_secs(12), receive).await;
    let mut inner = remote.lock();
    inner.pending.remove(&request);
    if !inner.knows(&headers) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    match result {
        Ok(Ok(Some(rows))) => json(StatusCode::OK, &rows),
        _ => StatusCode::CONFLICT.into_response(),
    }
}

async fn state(Shared(remote): Shared<Remote>, headers: HeaderMap) -> Response {
    let inner = remote.lock();
    if !inner.knows(&headers) {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    json(
        StatusCode::OK,
        &serde_json::json!({ "playing": inner.playing, "screen": inner.screen }),
    )
}

async fn command(Shared(remote): Shared<Remote>, headers: HeaderMap, body: Bytes) -> Response {
    let notice = {
        let inner = remote.lock();
        if !inner.knows(&headers) {
            return StatusCode::UNAUTHORIZED.into_response();
        }
        let Ok(command) = serde_json::from_slice::<Command>(&body) else {
            return StatusCode::BAD_REQUEST.into_response();
        };
        if command.action == "navigate" {
            steer(&command)
        } else if command.action == "act" {
            act(&command, &inner.screen)
        } else if command.action == "text" {
            write(&command, &inner.screen)
        } else {
            inner
                .playing
                .as_ref()
                .ok_or(StatusCode::CONFLICT)
                .and_then(|playing| check(&command, playing))
        }
    };
    match notice {
        Ok(notice) => {
            (remote.notify)(notice);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(code) => code.into_response(),
    }
}

#[tauri::command]
pub(super) async fn remote_status(remote: State<'_, Remote>) -> Result<Status> {
    Ok(remote.status())
}

/// Open the port on one of the addresses of this computer, the first by default.
#[tauri::command]
pub(super) async fn remote_start(
    remote: State<'_, Remote>,
    address: Option<Ipv4Addr>,
) -> Result<Status> {
    let chosen = networks()
        .into_iter()
        .map(|n| n.address)
        .find(|known| address.is_none_or(|wanted| wanted == *known))
        .ok_or("no_network")?;
    remote.start(chosen).await?;
    Ok(remote.status())
}

#[tauri::command]
pub(super) async fn remote_stop(remote: State<'_, Remote>) -> Result<Status> {
    remote.stop();
    Ok(remote.status())
}

/// Replace the pairing code.
#[tauri::command]
pub(super) async fn remote_code(remote: State<'_, Remote>) -> Result<Status> {
    {
        let mut inner = remote.lock();
        if inner.server.is_some() {
            inner.renew()?;
        }
    }
    Ok(remote.status())
}

#[tauri::command]
pub(super) async fn remote_revoke(remote: State<'_, Remote>, id: u32) -> Result<Status> {
    remote.lock().phones.retain(|p| p.id != id);
    Ok(remote.status())
}

/// What the page plays now, or nothing after leaving the player.
#[tauri::command]
pub(super) async fn remote_playing(
    remote: State<'_, Remote>,
    playing: Option<Playing>,
) -> Result<()> {
    remote.lock().playing = playing;
    Ok(())
}

/// What the current screen offers, whenever it changes.
#[tauri::command]
pub(super) async fn remote_screen(remote: State<'_, Remote>, screen: Screen) -> Result<()> {
    remote.lock().screen = screen.trim();
    Ok(())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    fn film() -> Playing {
        Playing {
            title: "Abismo".into(),
            caption: "Cine".into(),
            live: false,
            state: "playing".into(),
            position: 60.,
            duration: 600.,
            volume: 65.,
            muted: false,
            can_seek: true,
            can_next: false,
            can_back: false,
            fullscreen: false,
            sources: vec!["Servidor 1".into(), "Servidor 2".into()],
            source: 0,
            audio: vec![Choice {
                id: 1,
                label: "Español".into(),
                selected: true,
            }],
            subtitles: vec![Choice {
                id: 3,
                label: "Inglés".into(),
                selected: false,
            }],
        }
    }

    fn remote() -> (Remote, Arc<Mutex<Vec<Notice>>>) {
        let seen: Arc<Mutex<Vec<Notice>>> = Arc::default();
        let log = Arc::clone(&seen);
        let remote = Remote::with(Arc::new(move |n| log.lock().unwrap().push(n)));
        (remote, seen)
    }

    async fn ask(address: SocketAddr, head: &str, body: &str) -> (u16, String) {
        let mut socket = tokio::net::TcpStream::connect(address).await.unwrap();
        let length = body.len();
        let text = format!("{head}\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n{body}");
        socket.write_all(text.as_bytes()).await.unwrap();
        let mut response = String::new();
        socket.read_to_string(&mut response).await.unwrap();
        let status = response.split(' ').nth(1).unwrap().parse().unwrap();
        let body = response.split_once("\r\n\r\n").unwrap().1.to_owned();
        (status, body)
    }

    async fn send(address: SocketAddr, path: &str, key: &str, body: &str) -> (u16, String) {
        let head = format!(
            "POST {path} HTTP/1.1\r\nHost: {address}\r\nOrigin: http://{address}\r\n\
             User-Agent: Mozilla/5.0 (iPhone)\r\nAuthorization: Bearer {key}"
        );
        ask(address, &head, body).await
    }

    #[test]
    fn commands_follow_what_the_player_offers() {
        let ask = |action: &str, value, playing: &Playing| {
            let action = action.into();
            check(
                &Command {
                    action,
                    value,
                    text: None,
                },
                playing,
            )
        };
        let film = film();
        assert!(ask("pause", None, &film).is_ok());
        assert!(ask("seek", Some(300.), &film).is_ok());
        assert!(ask("volume", Some(100.), &film).is_ok());
        assert!(ask("fullscreen", None, &film).is_ok());
        assert!(ask("source", Some(1.), &film).is_ok());
        assert!(ask("audio", Some(1.), &film).is_ok());
        assert!(ask("subtitles", Some(3.), &film).is_ok());
        assert!(ask("subtitles", Some(-1.), &film).is_ok());
        for (action, value) in [
            ("source", Some(2.)),
            ("audio", Some(2.)),
            ("subtitles", Some(4.)),
        ] {
            assert_eq!(
                ask(action, value, &film),
                Err(StatusCode::CONFLICT),
                "{action}"
            );
        }
        for (action, value) in [
            ("volume", Some(101.)),
            ("volume", Some(f64::NAN)),
            ("volume", None),
            ("seek", Some(-1.)),
            ("jump", Some(1e9)),
            ("mute", Some(0.5)),
            ("pause", Some(1.)),
            ("exit", None),
            ("source", Some(0.5)),
            ("source", None),
            ("audio", Some(1.5)),
            ("subtitles", None),
            ("fullscreen", Some(1.)),
        ] {
            assert_eq!(
                ask(action, value, &film),
                Err(StatusCode::BAD_REQUEST),
                "{action}"
            );
        }
        assert_eq!(ask("next", None, &film), Err(StatusCode::CONFLICT));
        let channel = Playing {
            live: true,
            can_seek: false,
            can_next: true,
            ..film
        };
        assert_eq!(ask("jump", Some(10.), &channel), Err(StatusCode::CONFLICT));
        assert!(ask("next", None, &channel).is_ok());
    }

    #[test]
    fn arrows_ok_and_back_work_on_any_screen() {
        let steer = |value| {
            steer(&Command {
                action: "navigate".into(),
                value,
                text: None,
            })
        };
        for n in 0..=5 {
            assert_eq!(
                steer(Some(f64::from(n))),
                Ok(Notice::Command {
                    action: "navigate",
                    value: Some(f64::from(n))
                })
            );
        }
        for value in [None, Some(6.), Some(-1.), Some(1.5), Some(f64::NAN)] {
            assert_eq!(steer(value), Err(StatusCode::BAD_REQUEST), "{value:?}");
        }
    }

    #[test]
    fn codes_work_once_and_expire() {
        let mut inner = Inner::default();
        assert_eq!(inner.pair("000000", "Android"), Err(Refusal::Expired));
        inner.renew().unwrap();
        let digits = inner.code().unwrap().digits.clone();
        assert!(digits.len() == 6 && digits.bytes().all(|b| b.is_ascii_digit()));
        assert!(inner.pair(&digits, "Android").is_ok());
        assert_eq!(inner.pair(&digits, "Android"), Err(Refusal::Expired));

        inner.renew().unwrap();
        let digits = inner.code().unwrap().digits.clone();
        for _ in 1..ATTEMPTS {
            assert_eq!(inner.pair("x", "Android"), Err(Refusal::Wrong));
        }
        assert_eq!(inner.pair("x", "Android"), Err(Refusal::Expired));
        assert_eq!(inner.pair(&digits, "Android"), Err(Refusal::Expired));

        inner.renew().unwrap();
        let code = inner.code.as_mut().unwrap();
        code.deadline = Instant::now();
        let digits = code.digits.clone();
        assert_eq!(inner.pair(&digits, "Android"), Err(Refusal::Expired));
        assert_eq!(inner.phones.len(), 1);
    }

    #[tokio::test]
    async fn pairs_controls_and_revokes() {
        let (remote, seen) = remote();
        remote.start(Ipv4Addr::LOCALHOST).await.unwrap();
        remote.lock().playing = Some(film());
        let status = remote.status();
        let address = status.address.unwrap();
        let digits = status.code.unwrap().digits;

        assert_eq!(send(address, "/command", "", "{}").await.0, 401);
        assert_eq!(
            send(address, "/pair", "", r#"{"code":"no"}"#).await,
            (403, "\"wrong\"".into())
        );
        let (code, body) = send(address, "/pair", "", &format!(r#"{{"code":"{digits}"}}"#)).await;
        assert_eq!(code, 200);
        let body: serde_json::Value = serde_json::from_str(&body).unwrap();
        let key = body["key"].as_str().unwrap();
        let phones = remote.status().phones;
        assert_eq!(phones[0].name, "iPhone");

        assert_eq!(send(address, "/browse", "", "{}").await.0, 401);
        assert_eq!(
            send(address, "/browse", key, r#"{"kind":"credentials"}"#)
                .await
                .0,
            400
        );
        let pause = r#"{"action":"pause"}"#;
        assert_eq!(send(address, "/command", key, pause).await.0, 204);
        assert_eq!(
            send(address, "/command", key, r#"{"action":"exit"}"#)
                .await
                .0,
            400
        );
        let state =
            format!("GET /state HTTP/1.1\r\nHost: {address}\r\nAuthorization: Bearer {key}");
        let (code, body) = ask(address, &state, "").await;
        assert!(code == 200 && body.contains("\"title\":\"Abismo\""));
        assert_eq!(
            *seen.lock().unwrap(),
            [
                Notice::Changed,
                Notice::Command {
                    action: "pause",
                    value: None
                }
            ]
        );

        // The main actions of the screen, by position.
        let act = |n: &str| format!(r#"{{"action":"act","value":{n}}}"#);
        assert_eq!(send(address, "/command", key, &act("0")).await.0, 409);
        remote.lock().screen = Screen {
            actions: vec!["Reproducir".into(), "x".repeat(100)],
            field: None,
        }
        .trim();
        assert_eq!(remote.lock().screen.actions[1].len(), LABEL);
        let (_, body) = ask(address, &state, "").await;
        assert!(body.contains(r#""actions":["Reproducir","#));
        assert_eq!(send(address, "/command", key, &act("1")).await.0, 204);
        assert_eq!(send(address, "/command", key, &act("2")).await.0, 409);
        assert_eq!(send(address, "/command", key, &act("0.5")).await.0, 400);
        assert_eq!(
            seen.lock().unwrap().pop(),
            Some(Notice::Command {
                action: "act",
                value: Some(1.)
            })
        );

        // Typing into the focused field, with the whole text each time.
        let text = |t: &str| serde_json::json!({ "action": "text", "text": t }).to_string();
        assert_eq!(send(address, "/command", key, &text("ab")).await.0, 409);
        remote.lock().screen.field = Some(Field {
            label: "Buscar".into(),
            value: String::new(),
        });
        let (_, body) = ask(address, &state, "").await;
        assert!(body.contains(r#""field":{"label":"Buscar","value":""}"#));
        assert_eq!(send(address, "/command", key, &text("año\n")).await.0, 204);
        assert_eq!(
            seen.lock().unwrap().pop(),
            Some(Notice::Text {
                text: "año ".into()
            })
        );
        let long = "x".repeat(TEXT + 1);
        assert_eq!(send(address, "/command", key, &text(&long)).await.0, 413);
        let missing = r#"{"action":"text"}"#;
        assert_eq!(send(address, "/command", key, missing).await.0, 400);

        // With nothing playing the phone still moves around the screens.
        remote.lock().playing = None;
        assert_eq!(send(address, "/command", key, pause).await.0, 409);
        let ok = r#"{"action":"navigate","value":4}"#;
        assert_eq!(send(address, "/command", key, ok).await.0, 204);
        assert_eq!(seen.lock().unwrap().len(), 3);

        remote.lock().phones.retain(|p| p.id != phones[0].id);
        assert_eq!(send(address, "/command", key, ok).await.0, 401);
        assert_eq!(ask(address, &state, "").await.0, 401);
        assert_eq!(seen.lock().unwrap().len(), 3);
    }

    #[tokio::test]
    async fn other_sites_and_a_stopped_remote_get_nothing() {
        let (remote, _) = remote();
        remote.start(Ipv4Addr::LOCALHOST).await.unwrap();
        let address = remote.status().address.unwrap();
        let get = |host: &str| format!("GET / HTTP/1.1\r\nHost: {host}");
        let (code, body) = ask(address, &get(&address.to_string()), "").await;
        assert!(code == 200 && body.contains("/remote.js"));
        // A public name pointed at this computer.
        assert_eq!(ask(address, &get("evil.example"), "").await.0, 403);
        for origin in ["\r\nOrigin: http://evil.example", "\r\nOrigin: null", ""] {
            let head = format!("POST /pair HTTP/1.1\r\nHost: {address}{origin}");
            assert_eq!(ask(address, &head, r#"{"code":"1"}"#).await.0, 403);
        }
        let large = "x".repeat(BODY + 1);
        assert_eq!(send(address, "/pair", "", &large).await.0, 413);

        remote.stop();
        assert!(remote.status().address.is_none());
        assert!(remote.status().code.is_none());
        let closed = async {
            while tokio::net::TcpStream::connect(address).await.is_ok() {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        };
        tokio::time::timeout(Duration::from_secs(5), closed)
            .await
            .unwrap();
    }

    #[test]
    fn draws_the_address() {
        let (size, path) = draw("http://192.168.1.20:8790/#123456").unwrap();
        assert!(size >= 21 && path.starts_with("M0 0h1v1h-1z"));
    }
}
