// SPDX-License-Identifier: GPL-3.0-or-later
//! Local recommendations. Everything is computed on this device from the catalog, the
//! favorites and the viewing history of one source.

use super::{COLUMNS, Entry, JOIN, Result, Store, database, entry};
use htv_core::naming::fold;
use rusqlite::Connection;
use serde::Serialize;
use std::collections::{HashMap, HashSet};

const ROW: usize = 18;
/// Fewer titles than this would look like a mistake.
const ENOUGH: usize = 5;
const DAY: f64 = 86_400_000.;

/// Recommended titles. The page writes the heading from `kind` and `seed`.
#[derive(Serialize)]
pub(crate) struct Shelf {
    /// One of for-you, because, top-movie, top-series or discover.
    pub(crate) kind: &'static str,
    /// Title that explains a `because` row.
    pub(crate) seed: Option<String>,
    pub(crate) items: Vec<Entry>,
}

struct Title {
    row: i64,
    series: bool,
    id: String,
    name: String,
    station: String,
    locale: String,
    year: Option<i64>,
    rating: Option<f64>,
    features: Vec<String>,
    artwork: bool,
    favorite: bool,
    /// Milliseconds since it was last played, if ever.
    age: Option<f64>,
    /// Share already watched, or any progress in a series.
    watched: f64,
    adult: bool,
}

impl Title {
    /// How much this title says about the viewer's taste.
    fn weight(&self) -> f64 {
        let seen = match (self.age, self.watched) {
            (None, w) if w <= 0. => 0.,
            // Leaving in the first minutes is not a sign of interest.
            (_, w) if w < 0.08 => 0.1,
            (_, w) => 1. + w.min(1.),
        };
        let recent = self.age.map_or(0.5, |age| 0.5f64.powf(age / DAY / 45.));
        f64::from(u8::from(self.favorite)) * 1.5 + seen * recent.max(0.1)
    }

    fn fresh(&self) -> bool {
        !self.favorite && self.age.is_none() && self.watched <= 0. && !self.adult
    }

    /// Scores above 9.7 come from a handful of votes. Unknown ones count as average.
    fn quality(&self) -> f64 {
        self.rating
            .filter(|r| *r <= 9.7)
            .map_or(0.45, |r| ((r - 4.) / 5.).clamp(0., 1.))
    }
}

/// Rare traits such as a director say more than a common genre.
fn importance(feature: &str) -> f64 {
    match feature.as_bytes().first() {
        Some(b'd') => 2.5,
        Some(b'a') => 1.5,
        Some(b'g') => 1.,
        Some(b'c') => 0.6,
        _ => 0.3,
    }
}

fn titles(db: &Connection, id: i64) -> Result<Vec<Title>> {
    let mut query = db
        .prepare(
            "WITH shows AS (SELECT e.series_id AS id,MAX(a.played) AS played,
                MAX(a.position>0) AS started FROM activity a JOIN media e USING(account,kind,id)
                WHERE a.account=?1 AND a.kind='episode' GROUP BY e.series_id)
             SELECT m.rowid,m.kind='series',m.id,m.name,m.station,IFNULL(m.locale,''),m.year,
                m.rating,IFNULL(m.genres,''),m.category,
                IFNULL(json_extract(m.metadata,'$.director'),''),
                IFNULL(json_extract(m.metadata,'$.cast'),''),
                m.logo IS NOT NULL,IFNULL(a.favorite,0),
                unixepoch('subsec')*1000-COALESCE(a.played,w.played),
                CASE WHEN m.kind='series' THEN IFNULL(w.started,0)
                    WHEN a.duration>0 THEN a.position/a.duration ELSE 0 END,
                m.adult
             FROM media m LEFT JOIN activity a USING(account,kind,id)
             LEFT JOIN shows w ON m.kind='series' AND w.id=m.id
             WHERE m.account=?1 AND m.kind IN ('movie','series')",
        )
        .map_err(database)?;
    query
        .query_map([id], |r| {
            let mut features = Vec::new();
            let genres: String = r.get(8)?;
            features.extend(
                genres
                    .split('|')
                    .filter(|g| !g.is_empty())
                    .map(|g| format!("g:{g}")),
            );
            features.push(format!("c:{}", r.get::<_, String>(9)?));
            let people = |list: String, mark: &str, limit: usize| {
                list.split(',')
                    .map(fold)
                    .filter(|p| !p.is_empty())
                    .take(limit)
                    .map(|p| format!("{mark}:{p}"))
                    .collect::<Vec<_>>()
            };
            features.extend(people(r.get(10)?, "d", 2));
            features.extend(people(r.get(11)?, "a", 5));
            let year: Option<i64> = r.get(6)?;
            if let Some(year) = year {
                features.push(format!("y:{}", year / 10));
            }
            Ok(Title {
                row: r.get(0)?,
                series: r.get(1)?,
                id: r.get(2)?,
                name: r.get(3)?,
                station: r.get(4)?,
                locale: r.get(5)?,
                year,
                rating: r.get(7)?,
                features,
                artwork: r.get(12)?,
                favorite: r.get(13)?,
                age: r.get(14)?,
                watched: r.get(15)?,
                adult: r.get(16)?,
            })
        })
        .map_err(database)?
        .collect::<rusqlite::Result<_>>()
        .map_err(database)
}

/// Deterministic noise in 0..1, so the page changes every day but not on every visit.
fn jitter(row: i64, day: u64) -> f64 {
    let mut x = (row as u64) ^ day.wrapping_mul(0x9E37_79B9_7F4A_7C15);
    x = (x ^ (x >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
    x = (x ^ (x >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
    ((x ^ (x >> 31)) >> 11) as f64 / (1u64 << 53) as f64
}

/// Language of most of what the viewer plays, or of most of the catalog.
fn language(titles: &[Title], preferred: &str) -> String {
    if !preferred.is_empty() && titles.iter().any(|t| t.locale == preferred) {
        return preferred.to_owned();
    }
    let mut votes: HashMap<&str, f64> = HashMap::new();
    for title in titles.iter().filter(|t| !t.locale.is_empty() && !t.adult) {
        *votes.entry(&title.locale).or_default() += title.weight() * 1000. + 0.001;
    }
    votes
        .into_iter()
        .max_by(|a, b| a.1.total_cmp(&b.1).then_with(|| b.0.cmp(a.0)))
        .map(|(locale, _)| locale.to_owned())
        .unwrap_or_default()
}

/// Keep the best of each title, without repeating other editions or earlier rows.
fn pick<'a>(
    mut scored: Vec<(f64, &'a Title)>,
    used: &mut HashSet<&'a str>,
    limit: usize,
) -> Vec<&'a Title> {
    scored.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.row.cmp(&b.1.row)));
    let mut result = Vec::new();
    for (_, title) in scored {
        if result.len() == limit {
            break;
        }
        if used.insert(title.station.as_str()) {
            result.push(title);
        }
    }
    result
}

/// Spread the shorter list evenly over the longer one.
fn interleave<'a>(first: Vec<&'a Title>, second: Vec<&'a Title>) -> Vec<&'a Title> {
    let place = |i: usize, len: usize| (i as f64 + 0.5) / len as f64;
    let (a, b) = (first.len(), second.len());
    let mut all = first
        .into_iter()
        .enumerate()
        .map(|(i, t)| (place(i, a), t))
        .chain(
            second
                .into_iter()
                .enumerate()
                .map(|(i, t)| (place(i, b), t)),
        )
        .collect::<Vec<_>>();
    all.sort_by(|x, y| x.0.total_cmp(&y.0));
    all.into_iter().map(|(_, t)| t).collect()
}

fn similarity(seed: &Title, other: &Title) -> f64 {
    let shared = |mark: &str| {
        let count = |t: &Title| t.features.iter().filter(|f| f.starts_with(mark)).count();
        let both = seed
            .features
            .iter()
            .filter(|f| f.starts_with(mark) && other.features.contains(f))
            .count();
        let all = count(seed) + count(other) - both;
        if all == 0 {
            0.
        } else {
            both as f64 / all as f64
        }
    };
    let near = match (seed.year, other.year) {
        (Some(a), Some(b)) => (1. - (a - b).abs() as f64 / 25.).max(0.),
        _ => 0.3,
    };
    shared("g:") * 3.
        + shared("d:") * 2.
        + shared("a:") * 3.
        + shared("c:") * 0.8
        + f64::from(u8::from(seed.series == other.series)) * 0.4
        + near * 0.4
}

fn rows(db: &Connection, titles: &[&Title]) -> Result<Vec<Entry>> {
    let mut query = db
        .prepare(&format!("SELECT {COLUMNS} {JOIN} WHERE m.rowid=?1"))
        .map_err(database)?;
    titles
        .iter()
        .map(|t| query.query_row([t.row], entry).map_err(database))
        .collect()
}

impl Store {
    /// Rows for Home. `day` changes the selection, `preferred` is a language or empty.
    pub(crate) fn recommend(&self, id: i64, preferred: &str, day: u64) -> Result<Vec<Shelf>> {
        let mut db = self.catalog(id)?;
        let tx = db.transaction().map_err(database)?;
        let titles = titles(&tx, id)?;
        let locale = language(&titles, preferred);
        // Titles without a language mark may be in any.
        let candidates = titles
            .iter()
            .filter(|t| t.fresh() && (t.locale == locale || t.locale.is_empty()))
            .collect::<Vec<_>>();
        let newest = titles.iter().filter_map(|t| t.year).max().unwrap_or(0);
        let mut taste: HashMap<&str, f64> = HashMap::new();
        let mut known = 0.;
        for title in titles.iter().filter(|t| !t.adult) {
            let weight = title.weight();
            if weight > 0.2 {
                known += weight;
                for feature in &title.features {
                    *taste.entry(feature).or_default() += weight;
                }
            }
        }
        // Watched editions must not come back in another language.
        let mut used: HashSet<&str> = titles
            .iter()
            .filter(|t| !t.fresh())
            .map(|t| t.station.as_str())
            .collect();
        let mut result = Vec::new();
        let mut add = |kind, seed: Option<&Title>, picked: Vec<&Title>| -> Result<()> {
            if picked.len() >= ENOUGH {
                result.push(Shelf {
                    kind,
                    seed: seed.map(|t| t.name.clone()),
                    items: rows(&tx, &picked)?,
                });
            }
            Ok(())
        };
        if known > 0. {
            let score = |t: &Title| {
                let fit = t
                    .features
                    .iter()
                    .filter_map(|f| Some(taste.get(f.as_str())? * importance(f)))
                    .sum::<f64>()
                    / known;
                fit / (t.features.len() as f64).sqrt()
                    + t.quality() * 0.5
                    + f64::from(u8::from(t.artwork)) * 0.1
                    + jitter(t.row, day) * 0.25
            };
            // Catalogs describe series better than movies. Give each its share of the row.
            let series = titles
                .iter()
                .filter(|t| t.series && !t.adult)
                .map(Title::weight)
                .filter(|w| *w > 0.2)
                .sum::<f64>();
            let share = (ROW as f64 * (series / known).clamp(0.3, 0.7)).round() as usize;
            let mut choose = |series: bool, limit: usize| {
                let scored = candidates
                    .iter()
                    .filter(|t| t.series == series)
                    .map(|t| (score(t), *t))
                    .collect();
                pick(scored, &mut used, limit)
            };
            let shows = choose(true, share);
            let movies = choose(false, ROW - shows.len());
            add("for-you", None, interleave(movies, shows))?;
        }
        let mut seeds = titles
            .iter()
            .filter(|t| !t.adult && t.age.is_some() && t.watched >= 0.08)
            .collect::<Vec<_>>();
        seeds.sort_by(|a, b| {
            a.age
                .unwrap_or(f64::MAX)
                .total_cmp(&b.age.unwrap_or(f64::MAX))
        });
        for seed in seeds.into_iter().take(2) {
            let scored = candidates
                .iter()
                .map(|t| (similarity(seed, t), *t))
                .filter(|(score, _)| *score >= 1.6)
                .map(|(score, t)| (score + t.quality() + jitter(t.row, day) * 0.3, t))
                .collect();
            add("because", Some(seed), pick(scored, &mut used, ROW))?;
        }
        for (kind, series) in [("top-movie", false), ("top-series", true)] {
            let scored = candidates
                .iter()
                .filter(|t| {
                    t.series == series && t.rating.is_some_and(|r| (7.0..=9.7).contains(&r))
                })
                .map(|t| {
                    let age = t.year.map_or(15., |y| (newest - y).max(0) as f64);
                    let score = t.quality() + (1. - age / 20.).max(0.) * 0.3;
                    (score + jitter(t.row, day) * 0.15, *t)
                })
                .collect();
            add(kind, None, pick(scored, &mut used, ROW))?;
        }
        let scored = candidates
            .iter()
            .filter(|t| t.artwork && t.rating.is_none_or(|r| r >= 6.))
            .map(|t| (jitter(t.row, day.wrapping_add(7919)), *t))
            .collect();
        add("discover", None, pick(scored, &mut used, ROW))?;
        Ok(result)
    }

    /// Titles close to one, for its page.
    pub(crate) fn similar(&self, id: i64, kind: &str, media: &str) -> Result<Vec<Entry>> {
        let mut db = self.catalog(id)?;
        let tx = db.transaction().map_err(database)?;
        let titles = titles(&tx, id)?;
        let seed = titles
            .iter()
            .find(|t| t.id == media && t.series == (kind == "series"))
            .ok_or("not_found")?;
        let scored = titles
            .iter()
            .filter(|t| {
                t.station != seed.station
                    && t.adult == seed.adult
                    && (t.locale == seed.locale || t.locale.is_empty())
            })
            .map(|t| (similarity(seed, t), t))
            .filter(|(score, _)| *score >= 1.4)
            .map(|(score, t)| (score + t.quality() * 0.8, t))
            .collect();
        rows(&tx, &pick(scored, &mut HashSet::new(), ROW))
    }
}
