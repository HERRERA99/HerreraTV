// SPDX-License-Identifier: GPL-3.0-or-later
use crate::native::Native;
use serde::Serialize;
use std::{
    path::Path,
    sync::{
        Arc, Mutex, Weak,
        mpsc::{self, Receiver, RecvTimeoutError, Sender},
    },
    thread,
    time::{Duration, Instant},
};

pub(super) type Result<T> = std::result::Result<T, &'static str>;

// Serialize the decoder lifetimes even during rapid switching, without
// waiting for a network connection or destroying libmpv on the UI thread.
static DECODER: Mutex<()> = Mutex::new(());
const SAMPLE: Duration = Duration::from_millis(220);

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

fn validate_source(source: &str) -> Result<()> {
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

/// Initial state for a session.
#[derive(Clone, Copy)]
pub struct Options {
    /// Live sources reconnect and never seek.
    pub live: bool,
    /// Resume position in seconds.
    pub start: f64,
    /// Volume from 0 to 100.
    pub volume: f64,
    /// Start silenced.
    pub muted: bool,
}

/// Playback session. Dropping the owner cancels pending reconnects and releases the client.
pub struct Player {
    commands: Sender<Action>,
    snapshot: Arc<Mutex<Status>>,
}

impl Player {
    /// Start a session for a Rust-resolved media URL and the owning window's HWND.
    pub fn open(parent: isize, source: String, options: Options) -> Result<Self> {
        let Options {
            live,
            start,
            volume,
            muted,
        } = options;
        validate_source(&source)?;
        parse_action("volume", Some(volume))?;
        parse_action("seek", Some(start))?;
        let initial = Status {
            state: "loading",
            volume,
            muted,
            speed: 1.,
            ..Default::default()
        };
        let snapshot = Arc::new(Mutex::new(initial.clone()));
        let target = Arc::downgrade(&snapshot);
        let (commands, rx) = mpsc::channel();
        thread::Builder::new()
            .name("htv-playback".into())
            .spawn(move || {
                let mut session = Session {
                    source,
                    live,
                    start: if live { 0. } else { start },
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

struct Session {
    source: String,
    live: bool,
    start: f64,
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

    fn run(&mut self, parent: isize) -> Result<()> {
        let _guard = DECODER.lock().map_err(|_| "player")?;
        while self.target.strong_count() != 0 {
            let client = Native::open(
                parent,
                &self.source,
                self.start,
                self.status.volume,
                self.status.muted,
            )?;
            match self.play(client) {
                Err("source") if self.live && self.status.retries < 3 => {
                    let wait = Duration::from_secs(1 << self.status.retries);
                    self.status.retries += 1;
                    self.status.state = "reconnecting";
                    self.publish();
                    let deadline = Instant::now() + wait;
                    while Instant::now() < deadline {
                        match self
                            .rx
                            .recv_timeout(deadline.saturating_duration_since(Instant::now()))
                        {
                            Err(RecvTimeoutError::Disconnected) => return Ok(()),
                            Err(RecvTimeoutError::Timeout) => break,
                            Ok(Action::Volume(v)) => self.status.volume = v,
                            Ok(Action::Toggle("mute")) => self.status.muted = !self.status.muted,
                            Ok(_) => {}
                        }
                    }
                }
                result => return result,
            }
        }
        Ok(())
    }

    fn play(&mut self, mut native: Native) -> Result<()> {
        if self.status.fill {
            native.run(&["set", "panscan", "1"])?;
        }
        let mut last_sample = None::<Instant>;
        let mut progress = Instant::now();
        let mut previous = None;
        let mut last_tracks = None::<Instant>;
        while self.target.strong_count() != 0 {
            match self.rx.recv_timeout(Duration::from_millis(16)) {
                Err(RecvTimeoutError::Disconnected) => return Ok(()),
                Err(RecvTimeoutError::Timeout) => {}
                Ok(action) => {
                    match action {
                        Action::Toggle(key) => native.run(&["cycle", key])?,
                        Action::Volume(volume) => {
                            native.run(&["set", "volume", &volume.to_string()])?
                        }
                        Action::Speed(_) if self.live => {}
                        Action::Speed(speed) => {
                            native.run(&["set", "speed", &speed.to_string()])?;
                            self.status.speed = speed;
                        }
                        Action::Fill(fill) => {
                            native.run(&["set", "panscan", if fill { "1" } else { "0" }])?;
                            self.status.fill = fill;
                        }
                        Action::Seek(n) if !self.live => {
                            let _ = native.run(&["seek", &n.to_string(), "absolute+exact"]);
                        }
                        Action::Seek(_) => {}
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
            if let Some(reason) = native.end_reason() {
                // A dropped connection can also look like a clean end of file.
                let complete = self.status.position >= self.status.duration * 0.9;
                if reason == 0 && !self.live && complete {
                    self.status.state = "ended";
                    self.publish();
                    return Ok(());
                }
                return Err("source");
            }
            let raw = native.property("time-pos");
            let pos = raw.parse::<f64>().ok().filter(|n| n.is_finite());
            let paused = native.property("pause") == "yes";
            let waiting = native.property("paused-for-cache") == "yes";
            if pos.is_some() && (previous != pos || (paused && !waiting)) {
                progress = Instant::now();
                previous = pos;
            }
            if progress.elapsed() > Duration::from_secs(16) {
                return Err("source");
            }
            let s = &mut self.status;
            s.state = if pos.is_none() || waiting {
                "loading"
            } else if paused {
                "paused"
            } else {
                "playing"
            };
            s.position = pos.unwrap_or_default().max(0.);
            let number = |key| {
                native
                    .property(key)
                    .parse::<f64>()
                    .unwrap_or_default()
                    .max(0.)
            };
            s.duration = if self.live { 0. } else { number("duration") };
            s.seekable = !self.live && s.duration > 0. && native.property("seekable") == "yes";
            s.buffered = (s.position + number("demuxer-cache-duration")).min(s.duration);
            s.volume = number("volume");
            s.muted = native.property("mute") == "yes";
            s.width = number("width") as u32;
            s.height = number("height") as u32;
            if pos.is_some() && last_tracks.is_none_or(|t| t.elapsed() >= Duration::from_secs(2)) {
                s.tracks = tracks(&native);
                last_tracks = Some(Instant::now());
            }
            self.publish();
        }
        Ok(())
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
            path.to_string_lossy().into_owned(),
            Options {
                live: false,
                start: 5.,
                volume: 0.,
                muted: false,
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
        let unavailable = Player::open(
            parent as isize,
            invalid.to_string_lossy().into_owned(),
            Options {
                live: true,
                start: 0.,
                volume: 0.,
                muted: true,
            },
        )?;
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
    }
    #[test]
    fn restricted_inputs() {
        assert_eq!(caption(" Castellano 5.1 "), "Castellano 5.1");
        assert_eq!(caption("http://provider.test/user/pass"), "");
        assert!(validate_source("https://example.test/clip.mp4").is_ok());
        assert!(validate_source("https://example.test/a\nb").is_err());
        assert!(validate_source("memory://notmedia").is_err());
    }
}
