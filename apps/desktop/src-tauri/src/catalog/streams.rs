// SPDX-License-Identifier: GPL-3.0-or-later
use super::{Library, Result, State, background, stremio};
use std::{
    collections::VecDeque,
    sync::{
        Mutex,
        atomic::{AtomicU32, Ordering},
    },
    time::{Duration, Instant},
};
use stremio::Location;

#[derive(serde::Serialize)]
pub(crate) struct Choice {
    key: u32,
    label: String,
    torrent: bool,
}

struct Cached {
    key: u32,
    addon: i64,
    kind: String,
    media: String,
    video: String,
    location: Location,
    expires: Instant,
}

// Keep signed URLs and magnets out of the webview and persistent library.
static CACHE: Mutex<VecDeque<Cached>> = Mutex::new(VecDeque::new());
static NEXT: AtomicU32 = AtomicU32::new(1);

pub(super) fn resolve(
    key: u32,
    kind: &str,
    media: &str,
    active: &[i64],
) -> Result<(String, Location)> {
    CACHE
        .lock()
        .map_err(|_| "internal")?
        .iter()
        .find(|c| {
            c.key == key
                && c.kind == kind
                && c.media == media
                && active.contains(&c.addon)
                && c.expires > Instant::now()
        })
        .map(|c| (c.video.clone(), c.location.clone()))
        .ok_or("stream_expired")
}

#[tauri::command]
pub(crate) async fn search_cinemeta(kind: String, name: String) -> Result<Vec<stremio::Match>> {
    background(move || stremio::search(&kind, &name)).await
}

fn video_type(kind: &str, video: &str) -> Result<&'static str> {
    let mut parts = video.split(':');
    let digits = |s: &str| !s.is_empty() && s.len() <= 12 && s.bytes().all(|b| b.is_ascii_digit());
    if !parts
        .next()
        .and_then(|v| v.strip_prefix("tt"))
        .is_some_and(digits)
    {
        return Err("invalid");
    }
    match kind {
        "movie" if parts.next().is_none() => Ok("movie"),
        "episode"
            if parts.next().is_some_and(digits)
                && parts.next().is_some_and(digits)
                && parts.next().is_none() =>
        {
            Ok("series")
        }
        _ => Err("invalid"),
    }
}

#[tauri::command]
pub(crate) async fn addon_choices(
    state: State<'_, Library>,
    addon: i64,
    kind: String,
    media: String,
    video: String,
) -> Result<Vec<Choice>> {
    let db = state.store()?;
    background(move || {
        // Non-IMDb catalogs can use their own identifiers. Resolve them locally,
        // never treating an IPTV URL or playlist key as an add-on video ID.
        let (ty, video) = if video == "native" && matches!(kind.as_str(), "movie" | "episode") {
            let (_, raw) = db
                .providers(0, &kind, &media)?
                .into_iter()
                .find(|(provider, _)| db.source(*provider).is_ok_and(|s| s.kind == "stremio"))
                .ok_or("not_found")?;
            (if kind == "movie" { "movie" } else { "series" }, raw)
        } else {
            (video_type(&kind, &video)?, video)
        };
        if !db.addons("stream")?.contains(&addon) {
            return Err("stream_expired");
        }
        let results = stremio::streams(&db.source(addon)?.url, ty, &video)?;
        let mut cache = CACHE.lock().map_err(|_| "internal")?;
        let now = Instant::now();
        cache.retain(|c| c.expires > now);
        Ok(results
            .into_iter()
            .take(500)
            .map(|s| {
                let key = NEXT.fetch_add(1, Ordering::Relaxed);
                let torrent = matches!(s.location, Location::Torrent(..));
                if cache.len() >= 4096 {
                    cache.pop_front();
                }
                cache.push_back(Cached {
                    key,
                    addon,
                    kind: kind.clone(),
                    media: media.clone(),
                    video: video.clone(),
                    location: s.location,
                    expires: now + Duration::from_secs(900),
                });
                Choice {
                    key,
                    label: s.label,
                    torrent,
                }
            })
            .collect())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn episode_requires_both_numbers() {
        assert_eq!(video_type("episode", "tt0944947:0:1"), Ok("series"));
        assert!(video_type("movie", "tt0944947:1:1").is_err());
        assert!(video_type("episode", "tt0944947").is_err());
        assert!(video_type("movie", "tt123/..").is_err());
    }
}
