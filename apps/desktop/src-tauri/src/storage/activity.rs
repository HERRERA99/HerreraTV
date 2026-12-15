// SPDX-License-Identifier: GPL-3.0-or-later
//! Favorites, progress, watched state and history.

use super::{Result, Store, database};
use rusqlite::{TransactionBehavior, params};
use serde::Deserialize;

/// Part of the history to erase.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", tag = "type")]
pub(crate) enum Scope {
    /// Everything viewed in this source.
    All,
    /// Channels, movies or episodes.
    Kind { kind: String },
    /// A single entry.
    One { kind: String, media: String },
}

impl Store {
    pub(crate) fn favorite(&self, id: i64, kind: &str, media: &str, value: bool) -> Result<()> {
        let mut db = self.catalog(id)?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        let count = tx
            .execute(
                &format!(
                    "INSERT INTO {table}(account,kind,id,favorite)
            SELECT account,kind,id,?4 FROM media WHERE account=?1 AND kind=?2 AND id=?3
            ON CONFLICT(account,kind,id) DO UPDATE SET favorite=excluded.favorite",
                    table = self.activity_table()
                ),
                params![id, kind, media, value],
            )
            .map_err(database)?;
        if count == 0 {
            return Err("not_found");
        }
        if kind == "live" && !value {
            // The mark belongs to the channel, whichever source it was saved from.
            tx.execute(
                &format!(
                    "UPDATE {table} SET favorite=0 WHERE account=?1 AND kind='live' AND id IN
                 (SELECT v.id FROM media m JOIN media v USING(account,kind,station)
                  WHERE m.account=?1 AND m.kind='live' AND m.id=?2)",
                    table = self.activity_table()
                ),
                params![id, media],
            )
            .map_err(database)?;
        }
        tx.commit().map_err(database)
    }

    pub(crate) fn progress(
        &self,
        id: i64,
        kind: &str,
        media: &str,
        position: f64,
        duration: f64,
    ) -> Result<()> {
        if !duration.is_finite() || !position.is_finite() || duration < 0.0 || position < 0.0 {
            return Err("invalid");
        }
        let (position, duration) = if kind == "live" {
            (0.0, 0.0)
        } else {
            (position, duration)
        };
        let count = self
            .catalog(id)?
            .execute(
                &format!(
                    "INSERT INTO {table}(account,kind,id,position,duration,played)
            SELECT account,kind,id,?4,?5,CAST(unixepoch('subsec')*1000 AS INTEGER) FROM media
            WHERE account=?1 AND kind=?2 AND id=?3 AND kind!='series'
            ON CONFLICT(account,kind,id) DO UPDATE SET position=excluded.position,
                duration=excluded.duration,played=excluded.played,hidden=0",
                    table = self.activity_table()
                ),
                params![id, kind, media, position, duration],
            )
            .map_err(database)?;
        if count == 0 {
            return Err("not_found");
        }
        Ok(())
    }

    /// Set the watched state of a movie, an episode, a season or a whole series.
    pub(crate) fn watched(
        &self,
        id: i64,
        kind: &str,
        media: &str,
        season: Option<u32>,
        value: bool,
    ) -> Result<()> {
        let target = match kind {
            "movie" | "episode" => "m.kind=?2 AND m.id=?3 AND ?4 IS NULL",
            "series" => {
                "?2='series' AND m.kind='episode' AND m.series_id=?3
                 AND (?4 IS NULL OR IFNULL(m.season,1)=?4)"
            }
            _ => return Err("invalid"),
        };
        let db = self.catalog(id)?;
        let count = if value {
            // The real length keeps the progress bar meaningful when it is known.
            db.execute(
                &format!(
                    "INSERT INTO {table}(account,kind,id,position,duration)
                     SELECT m.account,m.kind,m.id,w.length,w.length FROM media m
                     JOIN (SELECT x.rowid AS target,MAX(1,IFNULL(CAST(
                        json_extract(x.metadata,'$.seconds') AS REAL),1)) AS length FROM media x
                        WHERE x.account=?1) w ON w.target=m.rowid
                     WHERE m.account=?1 AND {target}
                     ON CONFLICT(account,kind,id) DO UPDATE SET
                        duration=MAX(duration,excluded.duration),
                        position=MAX(duration,excluded.duration)",
                    table = self.activity_table()
                ),
                params![id, kind, media, season],
            )
        } else {
            db.execute(
                &format!(
                    "UPDATE {table} SET position=0,duration=0 WHERE rowid IN
                     (SELECT a.rowid FROM media m JOIN activity a USING(account,kind,id)
                      WHERE m.account=?1 AND {target})",
                    table = self.activity_table()
                ),
                params![id, kind, media, season],
            )
        }
        .map_err(database)?;
        if value && count == 0 {
            return Err("not_found");
        }
        Ok(())
    }

    /// Hide a title from Continue watching. Progress and history stay.
    pub(crate) fn dismiss(&self, id: i64, kind: &str, media: &str) -> Result<()> {
        self.catalog(id)?
            .execute(
                &format!(
                    "UPDATE {table} SET hidden=1 WHERE account=?1 AND (
                    (kind=?2 AND id=?3) OR (kind='episode' AND ?2='episode' AND id IN
                    (SELECT v.id FROM media m JOIN media v USING(account,series_id)
                     WHERE m.account=?1 AND m.kind='episode' AND m.id=?3)))",
                    table = self.activity_table()
                ),
                params![id, kind, media],
            )
            .map_err(database)?;
        Ok(())
    }

    /// Erase viewing activity. Favorites stay. Returns the number of entries removed.
    pub(crate) fn clear_history(&self, id: i64, scope: &Scope) -> Result<u32> {
        let (kind, media) = match scope {
            Scope::All => ("", ""),
            Scope::Kind { kind } => (kind.as_str(), ""),
            Scope::One { kind, media } => (kind.as_str(), media.as_str()),
        };
        if !matches!(kind, "" | "live" | "movie" | "episode")
            || (matches!(scope, Scope::One { .. }) && (kind.is_empty() || media.is_empty()))
            || (matches!(scope, Scope::Kind { .. }) && kind.is_empty())
        {
            return Err("invalid");
        }
        let mut db = self.catalog(id)?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        let count = tx
            .execute(
                &format!(
                    "UPDATE {table} SET played=NULL,position=0,duration=0,hidden=0
                 WHERE account=?1 AND (?2='' OR kind=?2) AND (?3='' OR id=?3)
                 AND (played IS NOT NULL OR position>0)",
                    table = self.activity_table()
                ),
                params![id, kind, media],
            )
            .map_err(database)?;
        tx.execute(
            &format!(
                "DELETE FROM {table} WHERE account=?1 AND favorite=0 AND played IS NULL
             AND position=0",
                table = self.activity_table()
            ),
            [id],
        )
        .map_err(database)?;
        tx.commit().map_err(database)?;
        u32::try_from(count).map_err(|_| "database")
    }
}
