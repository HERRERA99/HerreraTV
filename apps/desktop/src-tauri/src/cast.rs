// SPDX-License-Identifier: GPL-3.0-or-later
//! Shows this screen on a TV that pulls it, as a DLNA/UPnP media server. See ADR-0011.
//!
//! Some TVs, such as Toshiba and Hisense sets with VIDAA, accept videos "pushed" to their
//! renderer and then play nothing. Their media app does play what it opens itself, so while
//! the viewer keeps this on HerreraTV announces itself with SSDP as a media server holding
//! one video: the live picture of the screen. FFmpeg captures and encodes it only while a TV
//! reads the stream, as H.264 and AAC in an MPEG transport stream.
use axum::{
    Router,
    body::{Body, Bytes},
    extract::{DefaultBodyLimit, Request, State as Shared},
    http::{HeaderMap, HeaderValue, Method, StatusCode, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use htv_core::dlna;
use serde::{Deserialize, Serialize};
use std::{
    future::Future,
    io,
    net::{Ipv4Addr, SocketAddr, SocketAddrV4},
    path::{Path, PathBuf},
    pin::Pin,
    process::Stdio,
    sync::{Arc, Mutex, MutexGuard},
    task::{Context, Poll},
    time::Duration,
};
use tauri::{AppHandle, Emitter, State};
use tokio::{
    io::{AsyncRead, ReadBuf},
    net::{TcpListener, UdpSocket},
    process::{Child, ChildStdout, Command},
};
use tokio_util::{io::ReaderStream, sync::CancellationToken};

type Result<T> = std::result::Result<T, &'static str>;

/// Next to the remote's port, and another one when it is taken.
const PORT: u16 = 8791;
const FPS: u32 = 30;
/// Announce again well before a TV forgets the server.
const ANNOUNCE: Duration = Duration::from_secs(60);
/// The largest request is a SOAP action.
const BODY: usize = 16 * 1024;
/// Keeps FFmpeg from opening a console window.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const TITLE: &str = "Pantalla de HerreraTV";

/// Size and bit rate of the picture sent to the TV.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Quality {
    /// 1080p.
    #[default]
    High,
    /// 720p.
    Medium,
    /// 540p, for weak Wi-Fi.
    Low,
}

impl Quality {
    fn size(self) -> (u32, u32) {
        match self {
            Self::High => (1920, 1080),
            Self::Medium => (1280, 720),
            Self::Low => (960, 540),
        }
    }

    /// Video bit rate in kbit/s.
    fn rate(self) -> u32 {
        match self {
            Self::High => 8000,
            Self::Medium => 4500,
            Self::Low => 2500,
        }
    }
}

/// How the screen is captured and encoded, best first.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(super) enum Pipeline {
    /// Desktop Duplication, scaled and encoded on an NVIDIA GPU without leaving it.
    Gpu,
    /// Desktop Duplication, scaled by the processor, encoded with NVENC.
    GpuCopy,
    /// GDI capture and x264, on any computer.
    Cpu,
}

const PIPELINES: [Pipeline; 3] = [Pipeline::Gpu, Pipeline::GpuCopy, Pipeline::Cpu];

fn strings(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| (*s).to_owned()).collect()
}

/// Input, filter and encoder of the picture.
fn video(pipeline: Pipeline, quality: Quality) -> (Vec<String>, String, Vec<String>) {
    let (width, height) = quality.size();
    let rate = format!("{}k", quality.rate());
    let gop = FPS.to_string();
    // Keeps the shape of screens that are not 16:9, with black bars.
    let fit = format!(
        "scale={width}:{height}:force_original_aspect_ratio=decrease,\
         pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p"
    );
    let grab = vec![
        "-f".into(),
        "lavfi".into(),
        "-i".into(),
        format!("ddagrab=output_idx=0:framerate={FPS}:draw_mouse=1"),
    ];
    // Main profile without B-frames, as the DLNA profile and most TVs expect.
    let nvenc = [
        "-c:v",
        "h264_nvenc",
        "-preset",
        "p4",
        "-tune",
        "ll",
        "-rc",
        "cbr",
        "-b:v",
        &rate,
        "-maxrate",
        &rate,
        "-bufsize",
        &rate,
        "-g",
        &gop,
        "-bf",
        "0",
        "-profile:v",
        "main",
    ];
    match pipeline {
        Pipeline::Gpu => (
            grab,
            format!("hwmap=derive_device=cuda,scale_cuda={width}:{height}:format=nv12"),
            strings(&nvenc),
        ),
        Pipeline::GpuCopy => (
            grab,
            format!("hwdownload,format=bgra,{fit}"),
            strings(&nvenc),
        ),
        Pipeline::Cpu => (
            strings(&[
                "-f",
                "gdigrab",
                "-framerate",
                &gop,
                "-draw_mouse",
                "1",
                "-i",
                "desktop",
            ]),
            fit,
            strings(&[
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-tune",
                "zerolatency",
                "-b:v",
                &rate,
                "-maxrate",
                &rate,
                "-bufsize",
                &rate,
                "-g",
                &gop,
                "-bf",
                "0",
                "-profile:v",
                "main",
                "-level",
                "4.1",
            ]),
        ),
    }
}

const QUIET: [&str; 5] = ["-hide_banner", "-nostdin", "-loglevel", "error", "-y"];

/// A second of the picture into nothing, to learn whether this computer can do it.
fn trial(pipeline: Pipeline, quality: Quality) -> Vec<String> {
    let (input, filter, encoder) = video(pipeline, quality);
    let mut args = strings(&QUIET);
    args.extend(input);
    args.extend(strings(&["-t", "1", "-vf"]));
    args.push(filter);
    args.extend(encoder);
    args.extend(strings(&["-an", "-f", "null", "-"]));
    args
}

/// The stream for the TV, written to standard output. `sound` is a DirectShow device that
/// records what the computer plays; without one the TV gets silence, which keeps players
/// that expect an audio track happy.
fn stream(pipeline: Pipeline, quality: Quality, sound: Option<&str>) -> Vec<String> {
    let (input, filter, encoder) = video(pipeline, quality);
    let mut args = strings(&QUIET);
    args.extend(strings(&["-thread_queue_size", "512"]));
    args.extend(input);
    args.extend(strings(&["-thread_queue_size", "512"]));
    match sound {
        Some(device) => {
            args.extend(strings(&["-f", "dshow", "-audio_buffer_size", "50", "-i"]));
            args.push(format!("audio={device}"));
        }
        None => args.extend(strings(&[
            "-f",
            "lavfi",
            "-i",
            "anullsrc=channel_layout=stereo:sample_rate=48000",
        ])),
    }
    args.extend(strings(&["-map", "0:v:0", "-map", "1:a:0", "-vf"]));
    args.push(filter);
    args.extend(encoder);
    args.extend(strings(&[
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-ar",
        "48000",
        "-ac",
        "2",
        "-f",
        "mpegts",
        "-mpegts_flags",
        "+resend_headers",
        "-muxdelay",
        "0",
        "-muxpreload",
        "0",
        "-flush_packets",
        "1",
        "-metadata",
        "service_name=HerreraTV",
        "pipe:1",
    ]));
    args
}

/// A DirectShow device that records what the computer plays, from the device list FFmpeg
/// writes, such as `"Mezcla estéreo (Realtek(R) Audio)" (audio)`.
fn loopback(list: &str) -> Option<String> {
    const NAMES: [&str; 7] = [
        "mezcla estéreo",
        "stereo mix",
        "what u hear",
        "loopback",
        "virtual-audio-capturer",
        "cable output",
        "voicemeeter out",
    ];
    list.lines()
        .filter_map(|line| {
            let (head, _) = line.rsplit_once(" (audio)")?;
            let name = head.trim_end().strip_suffix('"')?;
            let start = name.find('"')?;
            Some(name[start + 1..].to_owned())
        })
        .find(|name| {
            let lower = name.to_lowercase();
            NAMES.iter().any(|known| lower.contains(known))
        })
}

/// Where FFmpeg was found.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Origin {
    /// Installed with HerreraTV, the build it was tested with.
    Bundled,
    /// Found in the folders of `PATH`.
    Path,
}

/// The copy installed with HerreraTV, by `scripts/prepare-player.ps1` during development.
fn bundled() -> Option<PathBuf> {
    #[cfg(debug_assertions)]
    let path = Some(
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../vendor/ffmpeg/bin/ffmpeg.exe"),
    );
    #[cfg(not(debug_assertions))]
    let path = std::env::current_exe()
        .ok()
        .map(|exe| exe.with_file_name("ffmpeg").join("ffmpeg.exe"));
    path
}

fn on_path(paths: &std::ffi::OsStr) -> Option<PathBuf> {
    std::env::split_paths(paths)
        .map(|dir| dir.join("ffmpeg.exe"))
        .find(|path| path.is_file())
}

/// FFmpeg installed with HerreraTV, or else one the user installed in `PATH`.
pub(super) fn ffmpeg() -> Option<(PathBuf, Origin)> {
    find(bundled(), std::env::var_os("PATH").as_deref())
}

fn find(bundled: Option<PathBuf>, paths: Option<&std::ffi::OsStr>) -> Option<(PathBuf, Origin)> {
    bundled
        .filter(|path| path.is_file())
        .map(|path| (path, Origin::Bundled))
        .or_else(|| paths.and_then(on_path).map(|path| (path, Origin::Path)))
}

fn command(program: &Path, args: &[String]) -> Command {
    let mut command = Command::new(program);
    command
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .creation_flags(CREATE_NO_WINDOW);
    command
}

/// The best pipeline this computer can run.
async fn probe(program: &Path, quality: Quality) -> Pipeline {
    for pipeline in PIPELINES {
        if pipeline == Pipeline::Cpu {
            break;
        }
        let run = command(program, &trial(pipeline, quality)).status();
        if let Ok(Ok(status)) = tokio::time::timeout(Duration::from_secs(15), run).await
            && status.success()
        {
            return pipeline;
        }
    }
    Pipeline::Cpu
}

async fn find_sound(program: &Path) -> Option<String> {
    let args = strings(&[
        "-hide_banner",
        "-list_devices",
        "true",
        "-f",
        "dshow",
        "-i",
        "dummy",
    ]);
    let mut command = command(program, &args);
    command.stderr(Stdio::piped());
    let output = tokio::time::timeout(Duration::from_secs(10), command.output())
        .await
        .ok()?
        .ok()?;
    loopback(&String::from_utf8_lossy(&output.stderr))
}

/// A stable identity, so the TV keeps recognizing this computer.
fn identity(data: &Path) -> String {
    let file = data.join("tv-server.id");
    if let Ok(text) = std::fs::read_to_string(&file) {
        let text = text.trim();
        if text.len() == 36 && text.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
            return text.to_owned();
        }
    }
    let mut bytes = [0u8; 16];
    let _ = ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut bytes);
    // Version 4, variant 1.
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    let hex: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    let id = format!(
        "{}-{}-{}-{}-{}",
        &hex[..8],
        &hex[8..12],
        &hex[12..16],
        &hex[16..20],
        &hex[20..]
    );
    let _ = std::fs::create_dir_all(data);
    let _ = std::fs::write(&file, &id);
    id
}

struct Server {
    address: SocketAddr,
    stop: CancellationToken,
}

#[derive(Default)]
struct Inner {
    server: Option<Server>,
    quality: Quality,
    pipeline: Option<Pipeline>,
    probing: bool,
    /// Looked up once: `Some(None)` means there is no such device.
    sound: Option<Option<String>>,
    /// Streams a TV is reading now.
    watching: u32,
    /// The stream a TV opened last. A TV opens it again rather than twice, so a new one
    /// replaces it.
    current: Option<CancellationToken>,
    /// The last stream ended before sending anything.
    failed: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Status {
    /// Where the TV finds the server, or nothing while it is off.
    address: Option<SocketAddr>,
    networks: Vec<super::remote::Network>,
    /// Name the TV shows.
    name: String,
    quality: Quality,
    /// Where FFmpeg was found, or nothing when it is missing.
    ffmpeg: Option<Origin>,
    pipeline: Option<Pipeline>,
    probing: bool,
    sound: Option<String>,
    watching: u32,
    failed: bool,
}

type Notify = Arc<dyn Fn() + Send + Sync>;

#[derive(Clone)]
pub(super) struct Cast {
    inner: Arc<Mutex<Inner>>,
    probe: Arc<tokio::sync::Mutex<()>>,
    notify: Notify,
    uuid: String,
    name: String,
}

impl Cast {
    pub(super) fn new(app: AppHandle, data: &Path) -> Self {
        Self::with(
            Arc::new(move || {
                let _ = app.emit_to("main", "cast", ());
            }),
            identity(data),
        )
    }

    fn with(notify: Notify, uuid: String) -> Self {
        let computer = std::env::var("COMPUTERNAME").unwrap_or_default();
        let name = if computer.is_empty() {
            "HerreraTV".to_owned()
        } else {
            format!("HerreraTV ({computer})")
        };
        Self {
            inner: Arc::default(),
            probe: Arc::default(),
            notify,
            uuid,
            name,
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
            Err(_) => TcpListener::bind((address, 0)).await.map_err(|_| "cast")?,
        };
        let local = listener.local_addr().map_err(|_| "cast")?;
        let (listen, speak) = sockets(address).map_err(|_| "cast")?;
        let stop = CancellationToken::new();
        let app = self.router(local);
        {
            let mut inner = self.lock();
            if let Some(old) = inner.server.replace(Server {
                address: local,
                stop: stop.clone(),
            }) {
                old.stop.cancel();
            }
            inner.failed = false;
        }
        let signal = stop.clone().cancelled_owned();
        tauri::async_runtime::spawn(async move {
            let _ = axum::serve(listener, app)
                .with_graceful_shutdown(signal)
                .await;
        });
        let location = format!("http://{local}{}", dlna::paths::DEVICE);
        let uuid = self.uuid.clone();
        tauri::async_runtime::spawn(announce(listen, speak, location, uuid, stop));
        // Learn what the computer can do before the TV asks, so the picture starts sooner.
        let cast = self.clone();
        tauri::async_runtime::spawn(async move {
            if let Some((program, _)) = ffmpeg() {
                cast.sound(&program).await;
                cast.pipeline(&program).await;
            }
        });
        Ok(())
    }

    /// Stop announcing, close the port and end every stream.
    pub(super) fn stop(&self) {
        let mut inner = self.lock();
        if let Some(server) = inner.server.take() {
            server.stop.cancel();
        }
        inner.current = None;
    }

    fn status(&self) -> Status {
        let networks = super::remote::networks();
        let inner = self.lock();
        Status {
            address: inner.server.as_ref().map(|s| s.address),
            networks,
            name: self.name.clone(),
            quality: inner.quality,
            ffmpeg: ffmpeg().map(|(_, origin)| origin),
            pipeline: inner.pipeline,
            probing: inner.probing,
            sound: inner.sound.clone().flatten(),
            watching: inner.watching,
            failed: inner.failed,
        }
    }

    async fn pipeline(&self, program: &Path) -> Pipeline {
        let _turn = self.probe.lock().await;
        let quality = {
            let mut inner = self.lock();
            if let Some(known) = inner.pipeline {
                return known;
            }
            inner.probing = true;
            inner.quality
        };
        (self.notify)();
        let found = probe(program, quality).await;
        {
            let mut inner = self.lock();
            inner.pipeline = Some(found);
            inner.probing = false;
        }
        (self.notify)();
        found
    }

    async fn sound(&self, program: &Path) -> Option<String> {
        if let Some(known) = self.lock().sound.clone() {
            return known;
        }
        let found = find_sound(program).await;
        self.lock().sound = Some(found.clone());
        found
    }

    /// Start capturing for a TV.
    async fn open(&self) -> Result<Feed> {
        let Some((program, _)) = ffmpeg() else {
            // The TV asked: say why nothing came.
            self.lock().failed = true;
            (self.notify)();
            return Err("ffmpeg");
        };
        let sound = self.sound(&program).await;
        let pipeline = self.pipeline(&program).await;
        let (quality, stop) = {
            let mut inner = self.lock();
            let server = inner.server.as_ref().ok_or("cast")?;
            let stop = server.stop.child_token();
            if let Some(old) = inner.current.replace(stop.clone()) {
                old.cancel();
            }
            (inner.quality, stop)
        };
        let mut command = command(&program, &stream(pipeline, quality, sound.as_deref()));
        command.stdout(Stdio::piped());
        let mut child = command.spawn().map_err(|_| "ffmpeg")?;
        let stdout = child.stdout.take().ok_or("ffmpeg")?;
        self.lock().watching += 1;
        (self.notify)();
        Ok(Feed {
            stdout,
            _child: child,
            stop: Box::pin(stop.clone().cancelled_owned()),
            token: stop,
            sent: 0,
            cast: self.clone(),
        })
    }

    fn screen(&self, address: SocketAddr) -> dlna::Screen {
        dlna::Screen {
            title: TITLE.into(),
            url: format!("http://{address}{}", dlna::paths::SCREEN),
            size: self.lock().quality.size(),
        }
    }

    fn router(&self, address: SocketAddr) -> Router {
        let xml = |body: String| {
            get(move || async move {
                (
                    [(header::CONTENT_TYPE, "text/xml; charset=\"utf-8\"")],
                    body,
                )
            })
        };
        let description = dlna::description(&self.uuid, &self.name, env!("CARGO_PKG_VERSION"));
        Router::new()
            .route(dlna::paths::DEVICE, xml(description))
            .route(dlna::paths::DIRECTORY, xml(dlna::directory_scpd()))
            .route(dlna::paths::CONNECTIONS, xml(dlna::connections_scpd()))
            .route(dlna::paths::DIRECTORY_CONTROL, post(control))
            .route(dlna::paths::CONNECTIONS_CONTROL, post(control))
            .route(
                dlna::paths::ICON,
                get(|| async {
                    (
                        [(header::CONTENT_TYPE, "image/png")],
                        include_bytes!("../icons/128x128.png").as_slice(),
                    )
                }),
            )
            .route(dlna::paths::SCREEN, get(screen))
            .fallback(events)
            .layer(DefaultBodyLimit::max(BODY))
            .layer(middleware::from_fn(move |request, next| {
                guard(address, request, next)
            }))
            .with_state((self.clone(), address))
    }
}

/// The picture on its way to the TV. Dropping it ends FFmpeg.
struct Feed {
    stdout: ChildStdout,
    _child: Child,
    stop: Pin<Box<tokio_util::sync::WaitForCancellationFutureOwned>>,
    token: CancellationToken,
    sent: u64,
    cast: Cast,
}

impl AsyncRead for Feed {
    fn poll_read(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
        buf: &mut ReadBuf<'_>,
    ) -> Poll<io::Result<()>> {
        // Ends the stream as if FFmpeg had finished.
        if self.stop.as_mut().poll(cx).is_ready() {
            return Poll::Ready(Ok(()));
        }
        let before = buf.filled().len();
        let result = Pin::new(&mut self.stdout).poll_read(cx, buf);
        self.sent += (buf.filled().len() - before) as u64;
        result
    }
}

impl Drop for Feed {
    fn drop(&mut self) {
        {
            let mut inner = self.cast.lock();
            inner.watching = inner.watching.saturating_sub(1);
            // FFmpeg gave up at once: look for another way next time.
            if self.sent == 0 && !self.token.is_cancelled() {
                inner.failed = true;
                inner.pipeline = None;
            } else if self.sent > 0 {
                inner.failed = false;
            }
        }
        (self.cast.notify)();
    }
}

type Site = (Cast, SocketAddr);

/// Accept only requests addressed to this server, so a web page cannot reach it through a
/// name pointed at this computer.
fn trusted(address: SocketAddr, headers: &HeaderMap) -> bool {
    headers.get(header::HOST).is_none_or(|host| {
        let host = host.to_str().unwrap_or_default();
        host == address.to_string() || host == address.ip().to_string()
    })
}

async fn guard(address: SocketAddr, request: Request, next: Next) -> Response {
    let mut response = if trusted(address, request.headers()) {
        next.run(request).await
    } else {
        StatusCode::FORBIDDEN.into_response()
    };
    if let Ok(value) = HeaderValue::from_str(&server_name()) {
        response.headers_mut().insert(header::SERVER, value);
    }
    response
}

fn server_name() -> String {
    format!(
        "Windows/10 UPnP/1.0 DLNADOC/1.50 HerreraTV/{}",
        env!("CARGO_PKG_VERSION")
    )
}

async fn control(
    Shared((cast, address)): Shared<Site>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    let soap = headers
        .get("soapaction")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    let body = String::from_utf8_lossy(&body);
    let answer = dlna::action(soap, &body)
        .ok_or(dlna::Fault(401))
        .and_then(|action| dlna::answer(&action, &cast.screen(address), 1));
    let (status, text) = match answer {
        Ok(text) => (StatusCode::OK, text),
        Err(fault) => (StatusCode::INTERNAL_SERVER_ERROR, dlna::fault(fault)),
    };
    (
        status,
        [(header::CONTENT_TYPE, "text/xml; charset=\"utf-8\"")],
        text,
    )
        .into_response()
}

/// Event subscriptions. Nothing changes, so they are accepted and never used.
async fn events(method: Method) -> Response {
    match method.as_str() {
        "SUBSCRIBE" => {
            let mut bytes = [0u8; 16];
            let _ = ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut bytes);
            let sid: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
            (
                StatusCode::OK,
                [
                    ("SID", format!("uuid:{sid}")),
                    ("TIMEOUT", "Second-1800".to_owned()),
                ],
            )
                .into_response()
        }
        "UNSUBSCRIBE" => StatusCode::OK.into_response(),
        _ => StatusCode::NOT_FOUND.into_response(),
    }
}

async fn screen(Shared((cast, _)): Shared<Site>, method: Method) -> Response {
    let headers = [
        (header::CONTENT_TYPE, dlna::MIME),
        (header::CACHE_CONTROL, "no-cache"),
        (
            header::HeaderName::from_static("transfermode.dlna.org"),
            "Streaming",
        ),
        (
            header::HeaderName::from_static("contentfeatures.dlna.org"),
            dlna::FEATURES,
        ),
    ];
    // TVs ask for the headers first. That must not start the capture.
    if method == Method::HEAD {
        return (StatusCode::OK, headers).into_response();
    }
    match cast.open().await {
        Ok(feed) => (
            StatusCode::OK,
            headers,
            Body::from_stream(ReaderStream::with_capacity(feed, 64 * 1024)),
        )
            .into_response(),
        Err(_) => StatusCode::SERVICE_UNAVAILABLE.into_response(),
    }
}

/// One socket listens for searches on the SSDP port, shared with Windows' own SSDP service;
/// the other answers and announces from the chosen address.
fn sockets(address: Ipv4Addr) -> io::Result<(UdpSocket, UdpSocket)> {
    use socket2::{Domain, Protocol, Socket, Type};
    let group = Ipv4Addr::from(dlna::SSDP_GROUP);
    let listen = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    listen.set_reuse_address(true)?;
    listen.bind(&SocketAddrV4::new(Ipv4Addr::UNSPECIFIED, dlna::SSDP_PORT).into())?;
    listen.join_multicast_v4(&group, &address)?;
    listen.set_nonblocking(true)?;
    let speak = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))?;
    speak.set_multicast_if_v4(&address)?;
    speak.set_multicast_ttl_v4(4)?;
    speak.set_multicast_loop_v4(true)?;
    speak.bind(&SocketAddrV4::new(address, 0).into())?;
    speak.set_nonblocking(true)?;
    Ok((
        UdpSocket::from_std(listen.into())?,
        UdpSocket::from_std(speak.into())?,
    ))
}

async fn announce(
    listen: UdpSocket,
    speak: UdpSocket,
    location: String,
    uuid: String,
    stop: CancellationToken,
) {
    let group = SocketAddr::from((Ipv4Addr::from(dlna::SSDP_GROUP), dlna::SSDP_PORT));
    let server = server_name();
    let all = dlna::announcements(&uuid);
    let shout = async |alive: bool| {
        for (kind, usn) in &all {
            let text = dlna::notify(kind, usn, &location, &server, alive);
            let _ = speak.send_to(text.as_bytes(), group).await;
        }
    };
    let mut timer = tokio::time::interval(ANNOUNCE);
    let mut buffer = [0u8; 2048];
    loop {
        tokio::select! {
            () = stop.cancelled() => {
                shout(false).await;
                return;
            }
            _ = timer.tick() => {
                // Datagrams get lost; say it twice.
                shout(true).await;
                shout(true).await;
            }
            received = listen.recv_from(&mut buffer) => {
                let Ok((length, from)) = received else { continue };
                let Some(search) = dlna::search(&buffer[..length]) else { continue };
                for (kind, usn) in dlna::matches(&search.target, &uuid) {
                    let target = if search.target == "ssdp:all" { &kind } else { &search.target };
                    let text = dlna::response(target, &usn, &location, &server);
                    let _ = speak.send_to(text.as_bytes(), from).await;
                }
            }
        }
    }
}

#[tauri::command]
pub(super) async fn cast_status(cast: State<'_, Cast>) -> Result<Status> {
    Ok(cast.status())
}

/// Announce the server on one of the addresses of this computer, the first by default.
#[tauri::command]
pub(super) async fn cast_start(cast: State<'_, Cast>, address: Option<Ipv4Addr>) -> Result<Status> {
    let chosen = super::remote::networks()
        .into_iter()
        .map(|n| n.address)
        .find(|known| address.is_none_or(|wanted| wanted == *known))
        .ok_or("no_network")?;
    cast.start(chosen).await?;
    Ok(cast.status())
}

#[tauri::command]
pub(super) async fn cast_stop(cast: State<'_, Cast>) -> Result<Status> {
    cast.stop();
    Ok(cast.status())
}

/// Applies the next time the TV opens the picture.
#[tauri::command]
pub(super) async fn cast_quality(cast: State<'_, Cast>, quality: Quality) -> Result<Status> {
    cast.lock().quality = quality;
    Ok(cast.status())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    fn cast() -> Cast {
        Cast::with(
            Arc::new(|| {}),
            "4d696e69-444c-164e-9d41-001122334455".into(),
        )
    }

    async fn ask(address: SocketAddr, head: &str, body: &str) -> (u16, String) {
        let mut socket = tokio::net::TcpStream::connect(address).await.unwrap();
        let length = body.len();
        let text = format!("{head}\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n{body}");
        socket.write_all(text.as_bytes()).await.unwrap();
        let mut response = String::new();
        socket.read_to_string(&mut response).await.unwrap();
        let status = response.split(' ').nth(1).unwrap().parse().unwrap();
        (status, response)
    }

    #[test]
    fn arguments_match_what_tvs_play() {
        let args = stream(
            Pipeline::Cpu,
            Quality::Medium,
            Some("Mezcla estéreo (Realtek)"),
        );
        let text = args.join(" ");
        assert!(text.contains("-f gdigrab -framerate 30"));
        assert!(text.contains("scale=1280:720:force_original_aspect_ratio=decrease"));
        assert!(text.contains("-c:v libx264") && text.contains("-profile:v main"));
        assert!(text.contains("-b:v 4500k") && text.contains("-bf 0"));
        assert!(args.contains(&"audio=Mezcla estéreo (Realtek)".to_owned()));
        assert!(text.contains("-c:a aac") && text.ends_with("-f mpegts -mpegts_flags +resend_headers -muxdelay 0 -muxpreload 0 -flush_packets 1 -metadata service_name=HerreraTV pipe:1"));

        let gpu = stream(Pipeline::Gpu, Quality::High, None).join(" ");
        assert!(gpu.contains("ddagrab=output_idx=0:framerate=30"));
        assert!(gpu.contains("scale_cuda=1920:1080:format=nv12"));
        assert!(gpu.contains("-c:v h264_nvenc") && gpu.contains("anullsrc"));
        let copy = stream(Pipeline::GpuCopy, Quality::Low, None).join(" ");
        assert!(copy.contains("hwdownload,format=bgra,scale=960:540"));

        let test = trial(Pipeline::GpuCopy, Quality::High).join(" ");
        assert!(test.contains("-t 1") && test.ends_with("-an -f null -"));
    }

    #[test]
    fn finds_a_device_that_records_the_speakers() {
        let list = "[dshow @ 0001] \"Micrófono (USB Audio)\" (audio)\n\
                    [dshow @ 0001]   Alternative name \"@device_cm_{33D9A762}\\wave_{A}\"\n\
                    [dshow @ 0001] \"Mezcla estéreo (Realtek(R) Audio)\" (audio)\n\
                    [dshow @ 0001] \"USB Camera\" (video)\n";
        assert_eq!(
            loopback(list).as_deref(),
            Some("Mezcla estéreo (Realtek(R) Audio)")
        );
        assert_eq!(loopback("[dshow @ 1] \"Micrófono\" (audio)\n"), None);
    }

    #[test]
    fn prefers_the_ffmpeg_installed_with_the_app() {
        let folder = tempfile::tempdir().unwrap();
        let installed = folder.path().join("ffmpeg").join("ffmpeg.exe");
        let elsewhere = folder.path().join("tools");
        std::fs::create_dir_all(installed.parent().unwrap()).unwrap();
        std::fs::create_dir_all(&elsewhere).unwrap();
        std::fs::write(elsewhere.join("ffmpeg.exe"), "").unwrap();
        let paths = std::env::join_paths([folder.path(), &elsewhere]).unwrap();

        // Not installed yet: the one in PATH.
        assert_eq!(
            find(Some(installed.clone()), Some(&paths)),
            Some((elsewhere.join("ffmpeg.exe"), Origin::Path))
        );
        std::fs::write(&installed, "").unwrap();
        assert_eq!(
            find(Some(installed.clone()), Some(&paths)),
            Some((installed.clone(), Origin::Bundled))
        );
        std::fs::remove_file(&installed).unwrap();
        assert_eq!(find(Some(installed), Some(folder.path().as_os_str())), None);
        assert_eq!(find(None, None), None);
    }

    #[tokio::test]
    async fn serves_the_description_and_the_listing() {
        let cast = cast();
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let address = listener.local_addr().unwrap();
        let app = cast.router(address);
        tokio::spawn(async move { axum::serve(listener, app).await });

        let (code, text) = ask(
            address,
            &format!("GET /dlna/device.xml HTTP/1.1\r\nHost: {address}"),
            "",
        )
        .await;
        assert_eq!(code, 200);
        assert!(text.contains("MediaServer:1") && text.contains("uuid:4d696e69"));
        assert!(text.contains("DLNADOC/1.50 HerreraTV/"));

        let body = r#"<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:Browse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><ObjectID>0</ObjectID><BrowseFlag>BrowseDirectChildren</BrowseFlag><Filter>*</Filter><StartingIndex>0</StartingIndex><RequestedCount>0</RequestedCount><SortCriteria></SortCriteria></u:Browse></s:Body></s:Envelope>"#;
        let head = format!(
            "POST /dlna/directory/control HTTP/1.1\r\nHost: {address}\r\n\
             SOAPACTION: \"urn:schemas-upnp-org:service:ContentDirectory:1#Browse\""
        );
        let (code, text) = ask(address, &head, body).await;
        assert_eq!(code, 200);
        assert!(text.contains("Pantalla de HerreraTV"));
        assert!(text.contains(&format!("http://{address}/screen.ts")));

        let (code, text) = ask(
            address,
            &format!("HEAD /screen.ts HTTP/1.1\r\nHost: {address}"),
            "",
        )
        .await;
        assert_eq!(code, 200);
        assert!(
            text.to_lowercase()
                .contains("transfermode.dlna.org: streaming")
        );
        assert_eq!(cast.lock().watching, 0);

        let (code, _) = ask(
            address,
            &format!("SUBSCRIBE /dlna/directory/events HTTP/1.1\r\nHost: {address}"),
            "",
        )
        .await;
        assert_eq!(code, 200);
        let (code, _) = ask(
            address,
            "GET /dlna/device.xml HTTP/1.1\r\nHost: evil.example",
            "",
        )
        .await;
        assert_eq!(code, 403);
    }
}
