// SPDX-License-Identifier: GPL-3.0-or-later
use super::{BTreeMap, Value, scalar};

// Keep only display fields, never whole provider objects or playback URLs.
pub(super) fn fields(row: &Value) -> BTreeMap<String, String> {
    let mut result = BTreeMap::new();
    for (name, aliases) in [
        (
            "collection",
            "belongs_to_collection.name collection.name collection_name saga collection",
        ),
        ("part", "collection_order collection.order part_number"),
        ("added", "added added_at"),
        ("modified", "last_modified"),
        ("original", "o_name original_name original_title"),
        ("genre", "genre genres"),
        ("cast", "cast actors starring"),
        ("director", "director directors"),
        ("writer", "writer writers screenplay"),
        ("creator", "creator created_by"),
        ("country", "country countries production_countries"),
        ("studio", "studio production_companies production network"),
        ("language", "language languages original_language"),
        ("audioLanguage", "audio.tags.language"),
        ("trailer", "youtube_trailer trailer"),
        ("votes", "vote_count rating_count_kinopoisk"),
        ("crew", "crew"),
        (
            "released",
            "releasedate releaseDate release_date first_air_date air_date",
        ),
        ("year", "year"),
        ("rating", "rating vote_average imdb_rating"),
        ("stars", "rating_5based"),
        ("age", "age mpaa_rating certification parental_rating"),
        ("duration", "duration"),
        ("seconds", "duration_secs"),
        ("runtime", "episode_run_time runtime"),
        ("tagline", "tagline"),
        ("awards", "awards"),
        ("status", "status"),
        ("format", "container_extension"),
        ("bitrate", "bitrate"),
        ("size", "size"),
        ("quality", "quality"),
        ("subtitles", "subtitles"),
        ("tmdb", "tmdb_id tmdb"),
        ("imdb", "imdb_id imdb"),
        ("width", "video.width"),
        ("height", "video.height"),
        ("video", "video.codec_name"),
        ("profile", "video.profile"),
        ("aspect", "video.display_aspect_ratio"),
        ("transfer", "video.color_transfer"),
        ("primaries", "video.color_primaries"),
        ("pixels", "video.pix_fmt"),
        ("frames", "video.avg_frame_rate video.r_frame_rate"),
        ("videoBitrate", "video.bit_rate video.tags.BPS"),
        ("audioBitrate", "audio.bit_rate audio.tags.BPS"),
        ("audio", "audio.codec_name"),
        ("layout", "audio.channel_layout"),
        ("channels", "audio.channels"),
        ("sampleRate", "audio.sample_rate"),
    ] {
        if let Some(value) = aliases
            .split_whitespace()
            .find_map(|key| text(key.split('.').fold(row, |v, k| &v[k])))
        {
            result.insert(name.to_owned(), value);
        }
    }
    // Some panels list every subtitle stream as reported by ffprobe.
    let subtitles = row["subtitles"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|s| {
            scalar(&s["tags"]["language"])
                .or_else(|| scalar(&s["language"]))
                .or_else(|| scalar(&s["lang"]))
        })
        .take(64)
        .collect::<Vec<_>>()
        .join(", ");
    if !subtitles.is_empty() {
        result.insert("subtitles".into(), subtitles);
    }
    if let Some(value) = result.get_mut("trailer") {
        // Providers send an ID or a full address. Keep the ID only.
        let id = value
            .rsplit(['/', '='])
            .next()
            .unwrap_or_default()
            .to_owned();
        if id.len() == 11
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        {
            *value = id;
        } else {
            result.remove("trailer");
        }
    }
    result
}

fn text(value: &Value) -> Option<String> {
    let part = |v: &Value| {
        scalar(v).or_else(|| scalar(&v["name"])).filter(|s| {
            s.len() <= 8192
                && !matches!(
                    s.to_ascii_lowercase().as_str(),
                    "null"
                        | "n/a"
                        | "unknown"
                        | "none"
                        | "0000-00-00"
                        | "00:00:00"
                        | "0"
                        | "0.0"
                        | "0/0"
                        | "-"
                )
        })
    };
    if let Some(list) = value.as_array() {
        let joined = list
            .iter()
            .filter_map(part)
            .take(100)
            .collect::<Vec<_>>()
            .join(", ");
        return (!joined.is_empty()).then_some(joined);
    }
    part(value)
}
