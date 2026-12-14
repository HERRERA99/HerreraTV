// SPDX-License-Identifier: GPL-3.0-or-later
//! Catalog pages, filters and their available values.

use super::{COLUMNS, Entry, FINISHED, JOIN, Result, Store, database, entry};
use htv_core::naming::fold;
use rusqlite::{Connection, params, params_from_iter, types::Value};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Optional restrictions. Empty values do not filter.
#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct Filters {
    pub(crate) genre: String,
    pub(crate) language: String,
    pub(crate) from: Option<u16>,
    pub(crate) to: Option<u16>,
    pub(crate) rating: Option<f64>,
    /// One of unseen, started or seen.
    pub(crate) state: String,
    /// Minimum vertical resolution.
    pub(crate) height: Option<u16>,
    /// One of added, title, title-desc, year, year-asc or rating.
    pub(crate) sort: String,
    /// Show the sources of a channel as one entry.
    pub(crate) grouped: bool,
    /// Leave out adult content.
    pub(crate) safe: bool,
    /// One of live, movie or series, for lists that mix them. Series include episodes.
    pub(crate) only: String,
}

/// Page request.
#[derive(Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(crate) struct Listing {
    pub(crate) kind: String,
    pub(crate) category: String,
    pub(crate) query: String,
    pub(crate) offset: u32,
    pub(crate) limit: u32,
    pub(crate) filters: Filters,
}

#[derive(Serialize)]
pub(crate) struct Page {
    pub(crate) items: Vec<Entry>,
    pub(crate) total: u32,
    pub(crate) categories: Vec<String>,
}

/// Values worth offering in the filters, most frequent first. Years go newest first.
#[derive(Default, Serialize)]
pub(crate) struct Facets {
    pub(crate) genres: Vec<(String, u32)>,
    pub(crate) languages: Vec<(String, u32)>,
    pub(crate) years: Vec<(u16, u32)>,
    pub(crate) heights: Vec<(u16, u32)>,
    pub(crate) rated: bool,
}

/// Conditions are fixed literals. Request values only enter as bound parameters.
struct Where {
    sql: String,
    values: Vec<Value>,
}

impl Where {
    fn and(&mut self, condition: &str, value: impl Into<Value>) {
        self.values.push(value.into());
        let place = format!("?{}", self.values.len());
        self.sql.push_str(" AND ");
        self.sql.push_str(&condition.replace('$', &place));
    }
    fn fixed(&mut self, condition: &str) {
        self.sql.push_str(" AND ");
        self.sql.push_str(condition);
    }
}

const TOUCHED: &str = "(IFNULL(a.position,0)>0 OR EXISTS(SELECT 1 FROM media e
    JOIN activity x USING(account,kind,id) WHERE e.account=m.account AND e.series_id=m.id
    AND m.kind='series' AND x.position>0))";

/// A series counts as seen when no known episode is left.
fn seen() -> String {
    format!(
        "(CASE WHEN m.kind='series' THEN
            EXISTS(SELECT 1 FROM media e WHERE e.account=m.account AND e.series_id=m.id)
            AND NOT EXISTS(SELECT 1 FROM media e LEFT JOIN activity a USING(account,kind,id)
                WHERE e.account=m.account AND e.series_id=m.id AND IFNULL({FINISHED},0)=0)
         ELSE IFNULL({FINISHED},0) END)"
    )
}

fn filter(listing: &Listing, query: &str, place: &mut Where, unified: bool) -> Result<()> {
    let f = &listing.filters;
    if !listing.category.is_empty() {
        let category = if unified {
            "EXISTS(SELECT 1 FROM main.media v JOIN accounts p ON p.id=v.account
                WHERE v.unified=m.id AND v.kind=m.kind AND p.active=1 AND v.category=$)"
        } else {
            "m.category=$"
        };
        place.and(category, listing.category.clone());
    }
    for word in query.split_whitespace().take(8) {
        let search = if unified {
            "(instr(m.search,$)>0 OR EXISTS(SELECT 1 FROM main.media v JOIN accounts p ON p.id=v.account
             WHERE v.unified=m.id AND v.kind=m.kind AND p.active=1 AND instr(v.search,$)>0))"
        } else {
            "instr(m.search,$)>0"
        };
        place.and(search, word.to_owned());
    }
    if !f.genre.is_empty() {
        place.and("instr(m.genres,$)>0", format!("|{}|", f.genre));
    }
    if !f.language.is_empty() {
        place.and("instr(m.audio,$)>0", format!("|{}|", f.language));
    }
    if let Some(year) = f.from {
        place.and("m.year>=$", i64::from(year));
    }
    if let Some(year) = f.to {
        place.and("m.year<=$", i64::from(year));
    }
    if let Some(rating) = f.rating.filter(|r| r.is_finite()) {
        place.and("m.rating>=$", rating);
    }
    if let Some(height) = f.height {
        place.and("m.height>=$", i64::from(height));
    }
    match f.state.as_str() {
        "" => (),
        "unseen" => place.fixed(&format!("NOT {TOUCHED}")),
        "started" => place.fixed(&format!("{TOUCHED} AND NOT {}", seen())),
        "seen" => place.fixed(&seen()),
        _ => return Err("invalid"),
    }
    if f.safe {
        place.fixed("m.adult=0");
    }
    match f.only.as_str() {
        "" => (),
        "live" => place.fixed("m.kind='live'"),
        "movie" => place.fixed("m.kind='movie'"),
        "series" => place.fixed("m.kind IN ('series','episode')"),
        _ => return Err("invalid"),
    }
    Ok(())
}

fn order(listing: &Listing) -> Result<&'static str> {
    let kind = listing.kind.as_str();
    // Perfect scores come from titles with a handful of votes.
    Ok(match listing.filters.sort.as_str() {
        "" if kind == "recent" => "a.played DESC",
        "" if kind.starts_with("continue") => "watched.seen DESC",
        "" if kind.starts_with("new-") => "m.added DESC,m.ordinal",
        "" => "m.ordinal",
        "added" => "m.added IS NULL,m.added DESC,m.ordinal",
        "title" if kind == "live" => "m.name COLLATE NOCASE,m.ordinal",
        "title" => "m.station,m.ordinal",
        "title-desc" => "m.station DESC,m.ordinal",
        "year" => "m.year IS NULL,m.year DESC,m.ordinal",
        "year-asc" => "m.year IS NULL,m.year,m.ordinal",
        "rating" => "m.rating IS NULL,m.rating>9.7,m.rating DESC,m.ordinal",
        _ => return Err("invalid"),
    })
}

fn condition(kind: &str) -> Result<&'static str> {
    Ok(match kind {
        "" => "m.kind!='episode'",
        "live" => "m.kind='live'",
        "movie" => "m.kind='movie'",
        "series" => "m.kind='series'",
        "favorites" => "a.favorite=1",
        "recent" => "a.played IS NOT NULL AND m.kind!='series'",
        "new-movie" => "m.kind='movie' AND m.added IS NOT NULL",
        "new-series" => "m.kind='series' AND m.added IS NOT NULL",
        "continue" => "m.kind IN ('movie','episode')",
        "continue-movie" => "m.kind='movie'",
        "continue-series" => "m.kind='episode'",
        _ => return Err("invalid"),
    })
}

/// Rank episodes before looking at progress, so a finished one leads to the next episode
/// instead of bringing back an older unfinished one.
fn watching(condition: &str) -> String {
    format!(
        "FROM (SELECT w.played AS seen, CASE WHEN w.done THEN (
            SELECT x.rowid FROM media x WHERE x.account=w.account AND x.series_id=w.series_id
            AND (IFNULL(x.season,1e9),IFNULL(x.episode,1e9),x.ordinal)
                >(IFNULL(w.season,1e9),IFNULL(w.episode,1e9),w.ordinal)
            AND NOT EXISTS(SELECT 1 FROM activity a WHERE a.account=x.account
                AND a.kind='episode' AND a.id=x.id AND {FINISHED})
            ORDER BY IFNULL(x.season,1e9),IFNULL(x.episode,1e9),x.ordinal LIMIT 1)
            ELSE w.target END AS target
          FROM (SELECT m.rowid AS target,m.account,m.series_id,m.season,m.episode,m.ordinal,
            a.played,a.position,a.hidden,{FINISHED} AS done,
            ROW_NUMBER() OVER (PARTITION BY m.kind,COALESCE(m.series_id,m.id)
                ORDER BY a.played DESC,m.ordinal DESC) AS rank
            FROM activity a JOIN media m USING(account,kind,id)
            WHERE a.account=?1 AND a.played IS NOT NULL AND {condition}) AS w
          WHERE w.rank=1 AND w.hidden=0 AND (w.done OR w.position>=5)) AS watched
        JOIN media m ON m.rowid=watched.target
        LEFT JOIN activity a USING(account,kind,id)
        LEFT JOIN media s ON s.account=m.account AND s.kind='series' AND s.id=m.series_id
        WHERE m.account=?1"
    )
}

impl Store {
    pub(crate) fn browse(&self, id: i64, listing: &Listing) -> Result<Page> {
        let kind = listing.kind.as_str();
        let condition = condition(kind)?;
        let continuing = kind.starts_with("continue");
        let query = fold(&listing.query);
        let mut place = Where {
            sql: if continuing {
                watching(condition)
            } else {
                format!("{JOIN} WHERE m.account=?1 AND {condition}")
            },
            values: vec![id.into()],
        };
        let mut groups = Where {
            sql: format!("{} AND m.category!=''", place.sql),
            values: place.values.clone(),
        };
        if listing.filters.safe {
            groups.fixed("m.adult=0");
        }
        filter(listing, &query, &mut place, id == 0)?;
        if id != 0 && listing.filters.grouped {
            // The first source that matches stands for the channel.
            let mut inner = String::from(
                "(m.kind!='live' OR m.ordinal=(SELECT MIN(v.ordinal) FROM media v
                 WHERE v.account=m.account AND v.kind='live' AND v.station=m.station",
            );
            if !listing.category.is_empty() {
                inner.push_str(" AND v.category=m.category");
            }
            // Parameters repeat the search words already bound for the outer row.
            let first = 2 + usize::from(!listing.category.is_empty());
            for i in 0..query.split_whitespace().take(8).count() {
                inner.push_str(&format!(" AND instr(v.search,?{})>0", first + i));
            }
            match kind {
                "favorites" => inner.push_str(
                    " AND EXISTS(SELECT 1 FROM activity f WHERE f.account=v.account
                      AND f.kind='live' AND f.id=v.id AND f.favorite=1)",
                ),
                "recent" => inner.push_str(
                    " AND EXISTS(SELECT 1 FROM activity f WHERE f.account=v.account
                      AND f.kind='live' AND f.id=v.id AND f.played IS NOT NULL)",
                ),
                _ => (),
            }
            inner.push_str("))");
            place.fixed(&inner);
        }
        let order = order(listing)?;
        // A match in the title beats one among the cast.
        let mut values = place.values.clone();
        let relevance = query.split_whitespace().next().map(|word| {
            values.push(word.to_owned().into());
            format!(
                "instr(substr(m.search,1,instr(m.search||char(10),char(10))),?{})=0,",
                values.len()
            )
        });
        let mut db = self.catalog(id)?;
        let tx = db.transaction().map_err(database)?;
        let categories = if continuing || kind.starts_with("new-") {
            Vec::new()
        } else if id == 0 && matches!(kind, "live" | "series" | "movie") {
            tx.prepare(
                "SELECT DISTINCT v.category FROM main.media v JOIN accounts p ON p.id=v.account
                WHERE v.kind=?1 AND p.active=1 AND v.category!='' AND (v.adult=0 OR NOT ?2)
                ORDER BY v.category COLLATE NOCASE",
            )
            .map_err(database)?
            .query_map(params![kind, listing.filters.safe], |r| r.get(0))
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)?
        } else {
            tx.prepare(&format!(
                "SELECT DISTINCT m.category {} ORDER BY m.category COLLATE NOCASE",
                groups.sql
            ))
            .map_err(database)?
            .query_map(params_from_iter(&groups.values), |r| r.get(0))
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)?
        };
        let total = tx
            .query_row(
                &format!("SELECT COUNT(*) {}", place.sql),
                params_from_iter(&place.values),
                |r| r.get(0),
            )
            .map_err(database)?;
        let items = tx
            .prepare(&format!(
                "SELECT {COLUMNS} {} ORDER BY {}{order},m.kind,m.id LIMIT {} OFFSET {}",
                place.sql,
                relevance.unwrap_or_default(),
                listing.limit.clamp(1, 500),
                listing.offset
            ))
            .map_err(database)?
            .query_map(params_from_iter(&values), entry)
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)?;
        Ok(Page {
            items,
            total,
            categories,
        })
    }

    pub(crate) fn facets(&self, id: i64, kind: &str, safe: bool) -> Result<Facets> {
        if !matches!(kind, "movie" | "series") {
            return Err("invalid");
        }
        let mut db = self.catalog(id)?;
        let tx = db.transaction().map_err(database)?;
        Ok(Facets {
            genres: keys(&tx, "genres", id, kind, safe)?,
            languages: keys(&tx, "audio", id, kind, safe)?,
            years: numbers(&tx, "year", id, kind, safe)?,
            heights: numbers(&tx, "height", id, kind, safe)?,
            rated: tx
                .query_row(
                    "SELECT EXISTS(SELECT 1 FROM media WHERE account=?1 AND kind=?2
                     AND rating IS NOT NULL)",
                    params![id, kind],
                    |r| r.get(0),
                )
                .map_err(database)?,
        })
    }

    pub(crate) fn category_rows(
        &self,
        id: i64,
        groups: &[(String, String)],
        safe: bool,
    ) -> Result<Vec<Vec<Entry>>> {
        if groups.len() > 8 {
            return Err("invalid");
        }
        let db = self.catalog(id)?;
        let mut query = db
            .prepare(&format!(
                "SELECT {COLUMNS} {JOIN}
            WHERE m.account=?1 AND m.kind=?2 AND (m.category=?3 OR (?1=0 AND EXISTS(
                SELECT 1 FROM main.media v JOIN accounts p ON p.id=v.account
                WHERE v.kind=m.kind AND v.unified=m.id AND v.category=?3 AND p.active=1)))
            AND (m.adult=0 OR NOT ?4)
            ORDER BY m.ordinal LIMIT 18"
            ))
            .map_err(database)?;
        groups
            .iter()
            .map(|(kind, category)| {
                if !matches!(kind.as_str(), "movie" | "series") {
                    return Err("invalid");
                }
                query
                    .query_map(params![id, kind, category, safe], entry)
                    .map_err(database)?
                    .collect::<rusqlite::Result<_>>()
                    .map_err(database)
            })
            .collect()
    }
}

/// Count the keys of a `|a|b|` column. The column name is a literal at every call.
fn keys(
    db: &Connection,
    column: &str,
    id: i64,
    kind: &str,
    safe: bool,
) -> Result<Vec<(String, u32)>> {
    let mut counts: HashMap<String, u32> = HashMap::new();
    let mut query = db
        .prepare(&format!(
            "SELECT {column},COUNT(*) FROM media WHERE account=?1 AND kind=?2
             AND {column} IS NOT NULL AND (adult=0 OR NOT ?3) GROUP BY {column}"
        ))
        .map_err(database)?;
    let rows = query
        .query_map(params![id, kind, safe], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, u32>(1)?))
        })
        .map_err(database)?;
    for row in rows {
        let (list, count) = row.map_err(database)?;
        for key in list.split('|').filter(|k| !k.is_empty()) {
            *counts.entry(key.to_owned()).or_default() += count;
        }
    }
    let mut result = counts.into_iter().collect::<Vec<_>>();
    result.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    Ok(result)
}

fn numbers(
    db: &Connection,
    column: &str,
    id: i64,
    kind: &str,
    safe: bool,
) -> Result<Vec<(u16, u32)>> {
    db.prepare(&format!(
        "SELECT {column},COUNT(*) FROM media WHERE account=?1 AND kind=?2
         AND {column} IS NOT NULL AND (adult=0 OR NOT ?3) GROUP BY {column} ORDER BY {column} DESC"
    ))
    .map_err(database)?
    .query_map(params![id, kind, safe], |r| Ok((r.get(0)?, r.get(1)?)))
    .map_err(database)?
    .collect::<rusqlite::Result<_>>()
    .map_err(database)
}
