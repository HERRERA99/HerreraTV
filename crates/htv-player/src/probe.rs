// SPDX-License-Identifier: GPL-3.0-or-later
//! Reads the tracks of a file without playing it.

use crate::{
    native::Native,
    playback::{DECODER, Result, SESSIONS, token, validate_source},
};
use std::{
    collections::BTreeMap,
    sync::atomic::Ordering,
    thread,
    time::{Duration, Instant},
};

const LIMIT: Duration = Duration::from_secs(15);
const CLOSING: Duration = Duration::from_secs(3);

/// Technical description of a file.
#[derive(Debug, Default)]
pub struct Details {
    /// Values by the names used in the title metadata.
    pub fields: BTreeMap<String, String>,
    /// Audio language tags in track order.
    pub audio: Vec<String>,
    /// Subtitle language tags in track order.
    pub subtitles: Vec<String>,
}

/// Open the file, read its headers and close it. Uses one provider connection for a moment
/// and yields to playback. Call on a worker thread.
pub fn probe(source: &str) -> Result<Details> {
    validate_source(source)?;
    let session = SESSIONS.load(Ordering::Relaxed);
    // Providers often allow a single connection, so never compete with the player.
    let asked = Instant::now();
    let _guard = loop {
        match DECODER.try_lock() {
            Ok(guard) => break guard,
            // The previous session may still be closing its connection.
            Err(_) if asked.elapsed() < CLOSING => thread::sleep(Duration::from_millis(50)),
            Err(_) => return Err("busy"),
        }
    };
    let native = Native::open(None, source, &[("network-timeout", "8")])?;
    let started = Instant::now();
    loop {
        let (ended, loaded) = native.events();
        if loaded {
            return Ok(read(&native));
        }
        if ended.is_some() {
            return Err("source");
        }
        if SESSIONS.load(Ordering::Relaxed) != session {
            return Err("busy");
        }
        if started.elapsed() > LIMIT {
            return Err("timeout");
        }
        thread::sleep(Duration::from_millis(20));
    }
}

fn read(native: &Native) -> Details {
    let mut result = Details::default();
    let mut add = |name: &str, value: String| {
        let value = token(value);
        if !value.is_empty() && value != "0" && value != "0.000000" {
            result.fields.entry(name.to_owned()).or_insert(value);
        }
    };
    add("format", native.property("file-format"));
    if let Ok(seconds) = native.property("duration").parse::<f64>()
        && seconds.is_finite()
    {
        add("seconds", format!("{seconds:.0}"));
    }
    let count = native
        .property("track-list/count")
        .parse::<usize>()
        .unwrap_or_default()
        .min(128);
    let (mut audio, mut subtitles) = (Vec::new(), Vec::new());
    for index in 0..count {
        let get = |key: &str| native.property(&format!("track-list/{index}/{key}"));
        let fields: &[(&str, &str)] = match get("type").as_str() {
            "video" if get("albumart") != "yes" => &[
                ("width", "demux-w"),
                ("height", "demux-h"),
                ("video", "codec"),
                ("profile", "codec-profile"),
                ("frames", "demux-fps"),
                ("dolbyVision", "dolby-vision-profile"),
            ],
            "audio" => {
                audio.push(token(get("lang")));
                &[
                    ("audio", "codec"),
                    ("channels", "demux-channel-count"),
                    ("sampleRate", "demux-samplerate"),
                ]
            }
            "sub" => {
                subtitles.push(token(get("lang")));
                &[]
            }
            _ => &[],
        };
        for (name, key) in fields {
            add(name, get(key));
        }
    }
    result.audio = audio;
    result.subtitles = subtitles;
    result
}
