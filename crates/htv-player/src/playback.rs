// SPDX-License-Identifier: GPL-3.0-or-later
use crate::{
    failover::{Health, Reason, Sample, Sources},
    native::Native,
};
use serde::Serialize;
use std::{
    path::Path,
    sync::{
        Arc, Mutex, Weak,
        atomic::{AtomicU32, Ordering},
        mpsc::{self, Receiver, RecvTimeoutError, Sender},
    },
    thread,
    time::{Duration, Instant},
};

pub(super) type Result<T> = std::result::Result<T, &'static str>;

// Serialize the decoder lifetimes even during rapid switching, without
// waiting for a network connection or destroying libmpv on the UI thread.
pub(super) static DECODER: Mutex<()> = Mutex::new(());
/// Counts sessions, so reading a file gives way to playback.
pub(super) static SESSIONS: AtomicU32 = AtomicU32::new(0);
const SAMPLE: Duration = Duration::from_millis(220);
const MEASURE: Duration = Duration::from_millis(900);
/// Time without any progress before giving up on a source.
const PATIENCE: Duration = Duration::from_secs(16);
/// The same, when another source is ready.
const IMPATIENCE: Duration = Duration::from_secs(9);

#[derive(Clone, Serialize)]
struct Track {
    kind: String,
    id: i32,
    /// ISO 639 code, or empty.
    lang: String,
    /// Short provider caption, or empty.
    title: String,
    selected: bool,
}

/// Measurements of the stream and the decoder. Zero or empty means unknown.
#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
struct Stats {
    /// Received bytes per second.
    speed: f64,
    /// Seconds ready to play.
    buffer: f64,
    /// Bytes ready to play.
    stored: f64,
    /// Estimated bytes received in this session.
    received: f64,
    /// Bits per second.
    video_bitrate: f64,
    /// Bits per second.
    audio_bitrate: f64,
    video: String,
    audio: String,
    channels: String,
    sample_rate: f64,
    format: String,
    /// Hardware decoder, or empty when decoding on the processor.
    decoder: String,
    /// Transfer curve, such as pq or hlg for HDR.
    transfer: String,
    /// Frame rate announced by the stream.
    frames: f64,
    /// Frame rate on screen.
    shown: f64,
    dropped: f64,
    /// Audio and video difference in seconds.
    sync: f64,
    /// Buffering pauses on the current source.
    pauses: u32,
    /// Seconds since the current source opened.
    uptime: f64,
}

/// Sanitized snapshot. Credentials, file paths and arbitrary metadata never cross IPC.
#[derive(Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    state: &'static str,
    position: f64,
    duration: f64,
    buffered: f64,
    volume: f64,
    muted: bool,
    seekable: bool,
    retries: u8,
    width: u32,
    height: u32,
    tracks: Vec<Track>,
    error: Option<&'static str>,
    speed: f64,
    fill: bool,
    /// Position of the current source in the list given on opening.
    source: usize,
    sources: usize,
    /// Changes of source, automatic or chosen.
    switches: u32,
    /// Why the last source was left.
    reason: Option<&'static str>,
    stats: Stats,
    /// Populated by the desktop window, independently of mpv's video settings.
    pub fullscreen: bool,
}

enum Action {
    Toggle(&'static str),
    Volume(f64),
    Speed(f64),
    Fill(bool),
    Seek(f64),
    Track(&'static str, i32),
    Source(usize),
    Auto(bool),
}

fn parse_action(name: &str, value: Option<f64>) -> Result<Action> {
    let n = value.unwrap_or(f64::NAN);
    match name {
        "pause" => Ok(Action::Toggle("pause")),
        "mute" => Ok(Action::Toggle("mute")),
        "volume" if (0.0..=100.0).contains(&n) => Ok(Action::Volume(n)),
        "speed" if (0.5..=2.0).contains(&n) => Ok(Action::Speed(n)),
        "fill" if n == 0.0 || n == 1.0 => Ok(Action::Fill(n == 1.0)),
        "seek" if n.is_finite() && n >= 0.0 => Ok(Action::Seek(n)),
        "source" if n.fract() == 0.0 && (0.0..64.0).contains(&n) => Ok(Action::Source(n as usize)),
        "auto" if n == 0.0 || n == 1.0 => Ok(Action::Auto(n == 1.0)),
        "audio" | "sub"
            if n.fract() == 0.0
                && ((1.0..=i32::MAX as f64).contains(&n) || (name == "sub" && n == -1.0)) =>
        {
            Ok(Action::Track(
                if name == "audio" { "aid" } else { "sid" },
                n as i32,
            ))
        }
        _ => Err("action"),
    }
}

pub(super) fn validate_source(source: &str) -> Result<()> {
    if source.chars().any(char::is_control) {
        return Err("source");
    }
    if source.starts_with("https://") || source.starts_with("http://") {
        return Ok(());
    }
    let path = Path::new(source);
    // Only drive-qualified paths, never UNC shares, device names or mpv protocols.
    if path.is_absolute() && source.as_bytes().get(1) == Some(&b':') && path.is_file() {
        return Ok(());
    }
    Err("source")
}

/// Language lists reach mpv as options. `no` turns subtitles off.
fn validate_languages(list: &str) -> Result<()> {
    let valid = |b: u8| b.is_ascii_alphanumeric() || matches!(b, b',' | b'-');
    if list.len() > 64 || !list.bytes().all(valid) {
        return Err("action");
    }
    Ok(())
}

/// Initial state for a session.
#[derive(Clone, Default)]
pub struct Options {
    /// Allow time for peers to deliver pieces after a seek.
    pub p2p: bool,
    /// Live sources reconnect and never seek.
    pub live: bool,
    /// Resume position in seconds.
    pub start: f64,
    /// Volume from 0 to 100.
    pub volume: f64,
    /// Start silenced.
    pub muted: bool,
    /// Move to another source when a live one fails or is about to.
    pub auto: bool,
    /// Preferred audio languages, separated by commas. May be empty.
    pub audio: String,
    /// Preferred subtitle languages, `no` or empty.
    pub subtitles: String,
    /// Subtitle language and HTTP URL pairs supplied by enabled add-ons.
    pub external_subtitles: Vec<(String, String)>,
}

/// Playback session. Dropping the owner cancels pending reconnects and releases the client.
pub struct Player {
    commands: Sender<Action>,
    snapshot: Arc<Mutex<Status>>,
}

impl Player {
    /// Start a session for Rust-resolved media URLs and the owning window's HWND. The first
    /// URL plays. The rest are interchangeable sources of the same live channel.
    pub fn open(parent: isize, urls: Vec<String>, options: Options) -> Result<Self> {
        if urls.is_empty() || (!options.live && urls.len() > 1) {
            return Err("source");
        }
        for url in &urls {
            validate_source(url)?;
        }
        parse_action("volume", Some(options.volume))?;
        parse_action("seek", Some(options.start))?;
        validate_languages(&options.audio)?;
        validate_languages(&options.subtitles)?;
        SESSIONS.fetch_add(1, Ordering::Relaxed);
        let initial = Status {
            state: "loading",
            volume: options.volume,
            muted: options.muted,
            speed: 1.,
            sources: urls.len(),
            ..Default::default()
        };
        let snapshot = Arc::new(Mutex::new(initial.clone()));
        let target = Arc::downgrade(&snapshot);
        let (commands, rx) = mpsc::channel();
        thread::Builder::new()
            .name("htv-playback".into())
            .spawn(move || {
                let mut session = Session {
                    sources: Sources::new(urls.len()),
                    urls,
                    start: if options.live { 0. } else { options.start },
                    options,
                    received: 0.,
                    status: initial,
                    rx,
                    target,
                };
                if let Err(code) = session.run(parent) {
                    session.status.state = "error";
                    session.status.error = Some(code);
                    session.publish();
                }
            })
            .map_err(|_| "player")?;
        Ok(Self { commands, snapshot })
    }

    /// Accept only explicit controls. None of the provided strings reach the command parser.
    pub fn control(&self, action: &str, value: Option<f64>) -> Result<()> {
        self.commands
            .send(parse_action(action, value)?)
            .map_err(|_| "stopped")
    }

    /// Read the latest state without blocking on native decoding.
    pub fn status(&self) -> Result<Status> {
        self.snapshot
            .lock()
            .map(|s| s.clone())
            .map_err(|_| "player")
    }
}

enum Outcome {
    Finished,
    Left(Reason),
}

struct Session {
    urls: Vec<String>,
    sources: Sources,
    options: Options,
    start: f64,
    received: f64,
    status: Status,
    rx: Receiver<Action>,
    target: Weak<Mutex<Status>>,
}

impl Session {
    fn publish(&self) {
        if let Some(target) = self.target.upgrade()
            && let Ok(mut snapshot) = target.lock()
        {
            snapshot.clone_from(&self.status);
        }
    }

    fn connect(&self, parent: isize) -> Result<Native> {
        let start = self.start.to_string();
        let volume = self.status.volume.to_string();
        let mut options = vec![
            ("start", start.as_str()),
            ("volume", &volume),
            ("mute", if self.status.muted { "yes" } else { "no" }),
            (
                "network-timeout",
                if self.options.p2p {
                    "60"
                } else if self.rotates() {
                    "6"
                } else {
                    "8"
                },
            ),
        ];
        if self.options.live {
            // A short head start absorbs jitter and gives time to notice a silent connection.
            options.extend([
                ("cache-pause-initial", "yes"),
                ("cache-pause-wait", "1.5"),
                // Broadcast clocks may start over. Counting from the first picture would leave
                // the position at zero until the clock catches up, as if playback had frozen.
                ("rebase-start-time", "no"),
            ]);
        }
        if !self.options.audio.is_empty() {
            options.push(("alang", &self.options.audio));
        }
        match self.options.subtitles.as_str() {
            "" => {}
            "no" => options.push(("sid", "no")),
            list => options.push(("slang", list)),
        }
        let url = self.urls.get(self.sources.current()).ok_or("source")?;
        Native::open(Some(parent), url, &options)
    }

    fn rotates(&self) -> bool {
        self.options.live && self.options.auto && self.urls.len() > 1
    }

    /// A film that never showed a picture will not recover, but a dropped one resumes.
    fn recoverable(&self) -> bool {
        self.options.live || self.status.position > 0.
    }

    fn run(&mut self, parent: isize) -> Result<()> {
        let _guard = DECODER.lock().map_err(|_| "player")?;
        while self.target.strong_count() != 0 {
            let client = self.connect(parent)?;
            let before = self.sources.current();
            let reason = match self.play(client)? {
                Outcome::Finished => return Ok(()),
                Outcome::Left(reason) => reason,
            };
            if !self.recoverable() {
                return Err("source");
            }
            if !self.options.live {
                self.start = self.status.position;
            }
            let wait = if reason == Reason::Chosen {
                Duration::ZERO
            } else {
                self.sources.failed(self.rotates()).ok_or("source")?
            };
            self.status.state = "reconnecting";
            self.status.reason = Some(reason.code());
            self.status.retries = self.sources.failures().min(255) as u8;
            self.status.stats = Stats::default();
            self.moved(before);
            self.publish();
            if !self.pause(wait) {
                return Ok(());
            }
        }
        Ok(())
    }

    /// Reflect a change of source in the snapshot.
    fn moved(&mut self, before: usize) {
        self.status.source = self.sources.current();
        // Choosing a source updates the list before the player leaves the old one.
        if self.status.source != before || self.status.reason == Some(Reason::Chosen.code()) {
            self.status.switches += 1;
            self.status.tracks.clear();
        }
    }

    /// Wait before reconnecting, still taking commands. Returns false when the owner left.
    fn pause(&mut self, wait: Duration) -> bool {
        let deadline = Instant::now() + wait;
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return true;
            }
            match self.rx.recv_timeout(left) {
                Err(RecvTimeoutError::Disconnected) => return false,
                Err(RecvTimeoutError::Timeout) => return true,
                Ok(Action::Volume(v)) => self.status.volume = v,
                Ok(Action::Toggle("mute")) => self.status.muted = !self.status.muted,
                Ok(Action::Fill(fill)) => self.status.fill = fill,
                Ok(Action::Auto(auto)) => self.options.auto = auto,
                Ok(Action::Source(index)) => {
                    if self.sources.choose(index) {
                        self.status.reason = Some(Reason::Chosen.code());
                        self.moved(index);
                        self.publish();
                        return true;
                    }
                }
                Ok(_) => {}
            }
        }
    }

    fn play(&mut self, mut native: Native) -> Result<Outcome> {
        if self.status.fill {
            native.run(&["set", "panscan", "1"])?;
        }
        let mut add_subtitles = true;
        let mut last_sample = None::<Instant>;
        let mut progress = Instant::now();
        let mut previous = None;
        let mut last_tracks = None::<Instant>;
        let mut last_stats = None::<Instant>;
        let mut health = Health::new();
        let opened = Instant::now();
        while self.target.strong_count() != 0 {
            match self.rx.recv_timeout(Duration::from_millis(16)) {
                Err(RecvTimeoutError::Disconnected) => return Ok(Outcome::Finished),
                Err(RecvTimeoutError::Timeout) => {}
                Ok(action) => {
                    match action {
                        Action::Toggle(key) => native.run(&["cycle", key])?,
                        Action::Volume(volume) => {
                            native.run(&["set", "volume", &volume.to_string()])?
                        }
                        Action::Speed(_) if self.options.live => {}
                        Action::Speed(speed) => {
                            native.run(&["set", "speed", &speed.to_string()])?;
                            self.status.speed = speed;
                        }
                        Action::Fill(fill) => {
                            native.run(&["set", "panscan", if fill { "1" } else { "0" }])?;
                            self.status.fill = fill;
                        }
                        Action::Seek(n) if !self.options.live => {
                            let _ = native.run(&["seek", &n.to_string(), "absolute+exact"]);
                        }
                        Action::Seek(_) => {}
                        Action::Auto(auto) => self.options.auto = auto,
                        Action::Source(index) => {
                            if index != self.sources.current() && self.sources.choose(index) {
                                return Ok(Outcome::Left(Reason::Chosen));
                            }
                        }
                        Action::Track(key, id) => {
                            let id = if id < 0 {
                                "no".to_owned()
                            } else {
                                id.to_string()
                            };
                            let _ = native.run(&["set", key, &id]);
                            last_tracks = None;
                        }
                    }
                    last_sample = None;
                }
            }
            native.pump()?;
            if last_sample.is_some_and(|t| t.elapsed() < SAMPLE) {
                continue;
            }
            last_sample = Some(Instant::now());
            if let (Some(reason), _) = native.events() {
                // A dropped connection can also look like a clean end of file.
                let complete = self.status.position >= self.status.duration * 0.9;
                if reason == 0 && !self.options.live && complete {
                    self.status.state = "ended";
                    self.publish();
                    return Ok(Outcome::Finished);
                }
                return Ok(Outcome::Left(Reason::Lost));
            }
            let raw = native.property("time-pos");
            let pos = raw.parse::<f64>().ok().filter(|n| n.is_finite());
            if pos.is_some() && add_subtitles {
                add_subtitles = false;
                for (lang, url) in &self.options.external_subtitles {
                    let _ = native.run(&["sub-add", url, "auto", lang, lang]);
                }
            }
            let paused = native.property("pause") == "yes";
            let waiting = native.property("paused-for-cache") == "yes";
            if pos.is_some() && (previous != pos || (paused && !waiting)) {
                progress = Instant::now();
                previous = pos;
            }
            let rotates = self.rotates();
            if progress.elapsed()
                > if self.options.p2p {
                    Duration::from_secs(75)
                } else if rotates {
                    IMPATIENCE
                } else {
                    PATIENCE
                }
            {
                return Ok(Outcome::Left(Reason::Stalled));
            }
            let number = |key| {
                native
                    .property(key)
                    .parse::<f64>()
                    .unwrap_or_default()
                    .max(0.)
            };
            let stored = stored(&native);
            let buffer = reserve(&native, stored);
            let mut speed = number("cache-speed");
            if paused {
                health.rest();
            } else {
                let sample = Sample {
                    playing: pos.is_some() && !waiting,
                    waiting,
                    buffer,
                    end: native.property("demuxer-cache-time").parse().ok(),
                    stored,
                    idle: native.property("demuxer-cache-idle") == "yes",
                };
                let now = Instant::now();
                if let Some(reason) = health.check(now, sample)
                    && rotates
                {
                    return Ok(Outcome::Left(reason));
                }
                if health.silent(now) {
                    speed = 0.;
                }
                if self.sources.failures() > 0 && health.proven(now) {
                    self.sources.worked();
                    self.status.retries = 0;
                }
            }
            let s = &mut self.status;
            s.state = if pos.is_none() || waiting {
                "loading"
            } else if paused {
                "paused"
            } else {
                "playing"
            };
            // Keep the last position while a film reconnects, so a new failure resumes there.
            if let Some(pos) = pos.filter(|_| !self.options.live) {
                s.position = pos.max(0.);
            }
            s.duration = if self.options.live {
                0.
            } else {
                number("duration")
            };
            s.seekable =
                !self.options.live && s.duration > 0. && native.property("seekable") == "yes";
            s.buffered = (s.position + buffer).min(s.duration);
            s.volume = number("volume");
            s.muted = native.property("mute") == "yes";
            s.width = number("width") as u32;
            s.height = number("height") as u32;
            if pos.is_some() && last_tracks.is_none_or(|t| t.elapsed() >= Duration::from_secs(2)) {
                s.tracks = tracks(&native);
                last_tracks = Some(Instant::now());
            }
            if last_stats.is_none_or(|t| t.elapsed() >= MEASURE) {
                let elapsed = last_stats.map_or(0., |t| t.elapsed().as_secs_f64());
                self.received += speed * elapsed;
                last_stats = Some(Instant::now());
                s.stats = Stats {
                    speed,
                    buffer,
                    stored,
                    received: self.received,
                    pauses: health.pauses(),
                    uptime: opened.elapsed().as_secs_f64(),
                    ..measure(&native)
                };
            }
            self.publish();
        }
        Ok(Outcome::Finished)
    }
}

/// Short technical names only. Anything unexpected becomes empty.
pub(super) fn token(raw: String) -> String {
    let valid = |c: char| c.is_ascii_alphanumeric() || "-_.,()".contains(c);
    if raw.len() <= 40 && raw.chars().all(valid) && raw != "no" {
        raw
    } else {
        String::new()
    }
}

/// Seconds ready to play. Timestamps that start over, as after an advert, leave mpv without a
/// duration for a while, so it is estimated from the size.
fn reserve(native: &Native, stored: f64) -> f64 {
    let number = |key| native.property(key).parse::<f64>().unwrap_or_default();
    let seconds = number("demuxer-cache-duration");
    if seconds > 0. {
        return seconds;
    }
    let rate = (number("video-bitrate") + number("audio-bitrate")) / 8.;
    if rate > 1000. { stored / rate } else { 0. }
}

/// Bytes ready to play. mpv only offers them inside a JSON object.
fn stored(native: &Native) -> f64 {
    field(&native.property("demuxer-cache-state"), "fw-bytes")
}

fn field(json: &str, name: &str) -> f64 {
    let Some((_, rest)) = json.split_once(&format!("\"{name}\":")) else {
        return 0.;
    };
    let end = rest.find([',', '}']).unwrap_or(rest.len());
    rest[..end].trim().parse().unwrap_or_default()
}

fn measure(native: &Native) -> Stats {
    let number = |key: &str| {
        let value = native.property(key).parse::<f64>().ok();
        value.filter(|n| n.is_finite()).unwrap_or_default()
    };
    let name = |key: &str| token(native.property(key));
    Stats {
        video_bitrate: number("video-bitrate"),
        audio_bitrate: number("audio-bitrate"),
        video: name("video-format"),
        audio: name("audio-codec-name"),
        channels: name("audio-params/channels"),
        sample_rate: number("audio-params/samplerate"),
        format: name("file-format"),
        decoder: name("hwdec-current"),
        transfer: name("video-params/gamma"),
        frames: number("container-fps"),
        shown: number("estimated-vf-fps"),
        dropped: number("frame-drop-count") + number("decoder-frame-drop-count"),
        sync: number("avsync"),
        ..Default::default()
    }
}

fn tracks(native: &Native) -> Vec<Track> {
    let count = native
        .property("track-list/count")
        .parse::<usize>()
        .unwrap_or_default()
        .min(128);
    (0..count)
        .filter_map(|index| {
            let get = |key: &str| native.property(&format!("track-list/{index}/{key}"));
            let kind = get("type");
            if !matches!(kind.as_str(), "audio" | "sub") {
                return None;
            }
            let id = get("id").parse::<i32>().ok()?;
            let mut lang = get("lang");
            if lang.len() > 16 || !lang.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
                lang.clear();
            }
            Some(Track {
                kind,
                id,
                lang,
                title: caption(&get("title")),
                selected: get("selected") == "yes",
            })
        })
        .collect()
}

/// Container metadata is untrusted and may repeat the stream address.
fn caption(raw: &str) -> String {
    let text = raw.trim();
    if text.contains("://") || text.chars().any(char::is_control) {
        return String::new();
    }
    text.chars().take(48).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "Requires Windows graphics and ./scripts/prepare-player.ps1 -WithFixture"]
    #[allow(unsafe_code)]
    fn embedded_clip() -> Result<()> {
        use std::ptr::null_mut;
        use windows_sys::Win32::UI::WindowsAndMessaging::*;
        // SAFETY: this test owns a hidden parent and pumps its messages on
        // this thread. Actual decoding uses the production worker unchanged.
        let parent = unsafe {
            CreateWindowExW(
                0,
                windows_sys::w!("STATIC"),
                null_mut(),
                WS_POPUP,
                0,
                0,
                640,
                360,
                null_mut(),
                null_mut(),
                null_mut(),
                null_mut(),
            )
        };
        assert!(!parent.is_null());
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../vendor/mpv/clip.mp4");
        let player = Player::open(
            parent as isize,
            vec![path.to_string_lossy().into_owned()],
            Options {
                start: 5.,
                audio: "es,spa".into(),
                ..Default::default()
            },
        )?;
        let pump = || {
            // SAFETY: messages target this test thread only.
            unsafe {
                let mut msg = MSG::default();
                while PeekMessageW(&mut msg, null_mut(), 0, 0, PM_REMOVE) != 0 {
                    TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
            thread::sleep(Duration::from_millis(10));
        };
        let wait = |predicate: fn(&Status) -> bool| {
            let started = Instant::now();
            loop {
                pump();
                if let Ok(status) = player.status() {
                    assert_eq!(status.error, None);
                    if predicate(&status) {
                        break;
                    }
                    assert!(
                        started.elapsed() < Duration::from_secs(10),
                        "timeout in {} at {}s ({}x{})",
                        status.state,
                        status.position,
                        status.width,
                        status.height
                    );
                }
            }
        };
        wait(|s| {
            s.state == "playing"
                && s.position > 5.2
                && s.width == 1280
                && s.seekable
                && s.tracks.iter().any(|t| t.kind == "audio")
                && s.stats.video == "h264"
                && s.stats.buffer > 0.
                && s.stats.stored > 0.
        });
        assert!(player.control("pause", None).is_ok());
        wait(|s| s.state == "paused");
        assert!(player.control("speed", Some(1.5)).is_ok());
        assert!(player.control("fill", Some(1.)).is_ok());
        assert!(player.control("mute", None).is_ok());
        assert!(player.control("volume", Some(23.)).is_ok());
        assert!(player.control("seek", Some(18.)).is_ok());
        wait(|s| s.muted && s.fill && s.speed == 1.5 && s.volume == 23. && s.position >= 17.9);
        drop(player);

        // A non-media file fails deterministically without any network.
        // Switching before the retry must release the exclusive decoder.
        let invalid = Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
        let invalid = invalid.to_string_lossy().into_owned();
        let live = Options {
            live: true,
            muted: true,
            auto: true,
            ..Default::default()
        };
        let unavailable = Player::open(parent as isize, vec![invalid.clone()], live.clone())?;
        let opened = Instant::now();
        loop {
            pump();
            let status = unavailable.status()?;
            if status.state == "reconnecting" {
                assert_eq!(status.retries, 1);
                break;
            }
            assert!(opened.elapsed() < Duration::from_secs(10));
        }
        drop(unavailable);

        // A broken source gives way to the next one without the viewer doing anything.
        let good = path.to_string_lossy().into_owned();
        let channel = Player::open(parent as isize, vec![invalid, good.clone()], live)?;
        let opened = Instant::now();
        loop {
            pump();
            let status = channel.status()?;
            if status.state == "playing" {
                assert_eq!((status.source, status.sources, status.switches), (1, 2, 1));
                assert_eq!(status.reason, Some("lost"));
                break;
            }
            assert!(opened.elapsed() < Duration::from_secs(10));
        }
        drop(channel);

        let files = thread::spawn(move || crate::probe(&good));
        while !files.is_finished() {
            pump();
        }
        let details = files.join().map_err(|_| "thread")??;
        assert_eq!(details.fields["width"], "1280");
        assert_eq!(details.fields["video"], "h264");
        assert_eq!(details.audio.len(), 1);
        let stopped = Instant::now();
        while DECODER.try_lock().is_err() {
            pump();
            assert!(stopped.elapsed() < Duration::from_secs(10));
        }
        // SAFETY: the worker has released its child before the parent.
        unsafe {
            DestroyWindow(parent);
        }
        Ok(())
    }
    #[test]
    fn permitted_actions() {
        assert!(parse_action("volume", Some(101.)).is_err());
        assert!(parse_action("volume", Some(0.)).is_ok());
        assert!(parse_action("speed", Some(4.)).is_err());
        assert!(parse_action("fill", Some(0.5)).is_err());
        assert!(parse_action("seek", Some(f64::NAN)).is_err());
        assert!(parse_action("audio", Some(2.5)).is_err());
        assert!(parse_action("sub", Some(-1.)).is_ok());
        assert!(parse_action("loadfile", None).is_err());
        assert!(parse_action("source", Some(2.)).is_ok());
        assert!(parse_action("source", Some(-1.)).is_err());
        assert!(validate_languages("es,spa,pt-br").is_ok());
        assert!(validate_languages("es --script=x").is_err());
    }
    #[test]
    fn restricted_inputs() {
        assert_eq!(caption(" Castellano 5.1 "), "Castellano 5.1");
        assert_eq!(
            field(r#"{"a":[{"b":1}],"fw-bytes":42,"c":3}"#, "fw-bytes"),
            42.
        );
        assert_eq!(field(r#"{"c":3}"#, "fw-bytes"), 0.);
        assert_eq!(token("d3d11va".into()), "d3d11va");
        assert_eq!(token("http://provider.test".into()), "");
        assert_eq!(caption("http://provider.test/user/pass"), "");
        assert!(validate_source("https://example.test/clip.mp4").is_ok());
        assert!(validate_source("https://example.test/a\nb").is_err());
        assert!(validate_source("memory://notmedia").is_err());
    }
}
