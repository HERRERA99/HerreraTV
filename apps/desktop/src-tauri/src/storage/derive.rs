// SPDX-License-Identifier: GPL-3.0-or-later
//! Columns computed from provider labels, for filters, sorting and grouping.

use super::{Result, database};
use htv_core::naming::{self, fold};
use rusqlite::{Connection, params};
use std::collections::BTreeMap;

pub(super) type Metadata = BTreeMap<String, String>;

pub(super) struct Derived {
    pub(super) name: String,
    pub(super) search: String,
    pub(super) locale: Option<&'static str>,
    pub(super) year: Option<u16>,
    pub(super) rating: Option<f64>,
    pub(super) height: Option<u16>,
    pub(super) station: String,
    pub(super) genres: Option<String>,
    pub(super) audio: Option<String>,
    pub(super) adult: bool,
}

fn bars(values: &[&str]) -> Option<String> {
    (!values.is_empty()).then(|| format!("|{}|", values.join("|")))
}

/// Cropped pictures keep their nominal class: 1920 × 800 is still 1080p.
fn class(metadata: &Metadata) -> Option<u16> {
    let size = |key: &str| metadata.get(key)?.parse::<u32>().ok().filter(|n| *n > 0);
    let (width, height) = (size("width")?, size("height").unwrap_or_default());
    Some(if width >= 3200 || height >= 1700 {
        2160
    } else if width >= 1700 || height >= 1000 {
        1080
    } else if width >= 1100 || height >= 700 {
        720
    } else {
        576
    })
}

pub(super) fn derive(kind: &str, title: &str, category: &str, metadata: &Metadata) -> Derived {
    let field = |key: &str| metadata.get(key).map(String::as_str).unwrap_or_default();
    let cleaned = naming::clean_label(title);
    let name = match kind {
        "live" => naming::channel(&cleaned, category),
        "episode" => naming::Name {
            title: naming::episode(&cleaned),
            ..Default::default()
        },
        _ => naming::title(&cleaned, category),
    };
    let mut search = fold(title);
    if matches!(kind, "movie" | "series") {
        // Titles come before the first line break, people after it.
        for key in ["original", "director", "creator", "cast"] {
            search.push('\n');
            search.push_str(&fold(field(key)));
        }
    }
    if cleaned != title {
        search.push('\n');
        search.push_str(&fold(&name.title));
    }
    let mut genres = naming::genres(field("genre"));
    if kind != "live" && genres.is_empty() {
        genres = naming::genres(category);
    }
    // Tracks read from the file beat the tag of the first stream, which is often wrong.
    let mut audio = naming::languages(field("audios"));
    if kind != "live" {
        if let Some(locale) = name.locale
            && !audio.contains(&locale)
        {
            audio.insert(0, locale);
        }
        if audio.is_empty() {
            audio = naming::languages(field("audioLanguage"));
        }
    }
    let digits = |text: &str| {
        text.split(|c: char| !c.is_ascii_digit())
            .filter(|part| part.len() == 4)
            .find_map(|part| part.parse().ok())
            .filter(|y| (1890..2100).contains(y))
    };
    Derived {
        search,
        locale: name.locale,
        year: name
            .year
            .or_else(|| digits(field("year")))
            .or_else(|| digits(field("released"))),
        rating: field("rating")
            .parse()
            .ok()
            .filter(|r| *r > 0. && *r <= 10.),
        height: class(metadata).or(name.height),
        station: name.key,
        genres: bars(&genres),
        audio: bars(&audio),
        adult: name.adult,
        name: name.title,
    }
}

/// Recompute every row of a source after a schema change.
pub(super) fn backfill(db: &Connection) -> Result<()> {
    let mut rows = db
        .prepare("SELECT rowid,kind,title,category,metadata FROM media")
        .map_err(database)?;
    let mut update = db
        .prepare(
            "UPDATE media SET name=?2,search=?3,locale=?4,year=?5,rating=?6,height=?7,station=?8,
             genres=?9,audio=?10,adult=?11 WHERE rowid=?1",
        )
        .map_err(database)?;
    let mut dividers = Vec::new();
    let mut query = rows.query([]).map_err(database)?;
    // Collect first: SQLite may revisit rows changed during a scan.
    let mut pending = Vec::new();
    while let Some(row) = query.next().map_err(database)? {
        let id: i64 = row.get(0).map_err(database)?;
        let kind: String = row.get(1).map_err(database)?;
        let title: String = row.get(2).map_err(database)?;
        let category: String = row.get(3).map_err(database)?;
        let metadata: Option<String> = row.get(4).map_err(database)?;
        if kind == "live" && naming::separator(&title) {
            dividers.push(id);
            continue;
        }
        let metadata = metadata
            .and_then(|m| serde_json::from_str(&m).ok())
            .unwrap_or_default();
        pending.push((id, derive(&kind, &title, &category, &metadata)));
    }
    for (id, d) in pending {
        update
            .execute(params![
                id, d.name, d.search, d.locale, d.year, d.rating, d.height, d.station, d.genres,
                d.audio, d.adult
            ])
            .map_err(database)?;
    }
    for id in dividers {
        db.execute("DELETE FROM media WHERE rowid=?1", [id])
            .map_err(database)?;
    }
    Ok(())
}

/// Refresh the computed columns of one title after its metadata changed.
pub(super) fn update(db: &Connection, id: i64, kind: &str, media: &str) -> Result<()> {
    let (title, category, metadata): (String, String, Option<String>) = db
        .query_row(
            "SELECT title,category,metadata FROM media WHERE account=?1 AND kind=?2 AND id=?3",
            params![id, kind, media],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(database)?;
    let metadata = metadata
        .and_then(|m| serde_json::from_str(&m).ok())
        .unwrap_or_default();
    let d = derive(kind, &title, &category, &metadata);
    db.execute(
        "UPDATE media SET search=?4,year=?5,rating=?6,height=?7,genres=?8,audio=?9
         WHERE account=?1 AND kind=?2 AND id=?3",
        params![
            id, kind, media, d.search, d.year, d.rating, d.height, d.genres, d.audio
        ],
    )
    .map_err(database)?;
    Ok(())
}
