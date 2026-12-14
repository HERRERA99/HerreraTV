// SPDX-License-Identifier: GPL-3.0-or-later
//! Local programme guide.

use super::{Result, Store, database, vault};
use htv_core::{
    guide::{Channel, Guide, Programme},
    naming::fold,
    sources::Source,
};
use rusqlite::{OptionalExtension, Row, TransactionBehavior, params};
use serde::Serialize;

/// Programme as shown in the page. Times are Unix seconds.
#[derive(Serialize)]
pub(crate) struct Broadcast {
    pub(crate) start: i64,
    pub(crate) stop: i64,
    pub(crate) title: String,
    pub(crate) description: Option<String>,
}

/// Programmes on air and up next for a channel.
#[derive(Serialize)]
pub(crate) struct OnAir {
    pub(crate) id: String,
    pub(crate) items: Vec<Broadcast>,
}

fn broadcast(row: &Row<'_>) -> rusqlite::Result<Broadcast> {
    Ok(Broadcast {
        start: row.get(0)?,
        stop: row.get(1)?,
        title: row.get(2)?,
        description: row.get(3)?,
    })
}

// Sources of a channel may come with a guide only in some of them.
const CHANNEL: &str =
    "(SELECT v.account,v.guide FROM media m JOIN media v USING(account,kind,station)
    JOIN accounts a ON a.id=v.account
    WHERE ((?1=0 AND m.unified=?2 AND a.active=1) OR (m.account=?1 AND m.id=?2))
    AND m.kind='live' AND v.guide IS NOT NULL
    AND EXISTS(SELECT 1 FROM programmes x WHERE x.account=v.account AND x.channel=v.guide)
    ORDER BY v.id!=m.id LIMIT 1)";

impl Store {
    /// Source, sealed playlist guide address and channels that need a guide.
    pub(crate) fn guide_request(&self, id: i64) -> Result<(Source, Option<String>, Vec<Channel>)> {
        let db = self.connect()?;
        let vault = vault(&db, id)?;
        let sealed: Option<Vec<u8>> = db
            .query_row("SELECT guide FROM accounts WHERE id=?1", [id], |r| r.get(0))
            .map_err(database)?;
        let url = sealed
            .map(|data| vault.reveal("guide", "", data))
            .transpose()?;
        let channels = db
            .prepare(
                "SELECT DISTINCT station,guide FROM media WHERE account=?1 AND kind='live'
                 ORDER BY ordinal",
            )
            .map_err(database)?
            .query_map([id], |r| {
                Ok(Channel {
                    key: r.get(0)?,
                    guide: r.get(1)?,
                })
            })
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)?;
        Ok((vault.source, url, channels))
    }

    pub(crate) fn set_guide_url(&self, id: i64, url: Option<&str>) -> Result<()> {
        let db = self.connect()?;
        let sealed = url
            .map(|url| vault(&db, id)?.seal("guide", "", url))
            .transpose()?;
        db.execute(
            "UPDATE accounts SET guide=?2 WHERE id=?1",
            params![id, sealed],
        )
        .map_err(database)?;
        Ok(())
    }

    /// Replace the guide. An empty file keeps the previous one.
    pub(crate) fn save_guide(&self, id: i64, guide: &Guide) -> Result<u32> {
        if guide.programmes.is_empty() {
            return Err("no_guide");
        }
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        tx.execute("DELETE FROM programmes WHERE account=?1", [id])
            .map_err(database)?;
        insert(&tx, id, &guide.programmes)?;
        {
            let mut update = tx
                .prepare(
                    "UPDATE media SET guide=?3 WHERE account=?1 AND kind='live' AND station=?2",
                )
                .map_err(database)?;
            for (key, channel) in &guide.matches {
                update
                    .execute(params![id, key, channel])
                    .map_err(database)?;
            }
        }
        let updated = tx
            .execute("UPDATE accounts SET guided=unixepoch() WHERE id=?1", [id])
            .map_err(database)?;
        if updated == 0 {
            return Err("not_found");
        }
        tx.commit().map_err(database)?;
        u32::try_from(guide.programmes.len()).map_err(|_| "database")
    }

    /// Guide identifier of an Xtream channel without programmes right now.
    pub(crate) fn unlisted(&self, id: i64, media: &str) -> Result<Option<String>> {
        let db = self.connect()?;
        let row: Option<(Option<String>, bool)> = db
            .query_row(
                "SELECT guide,EXISTS(SELECT 1 FROM programmes p WHERE p.account=m.account
                    AND p.channel=m.guide AND p.start<=unixepoch() AND p.stop>unixepoch())
                 FROM media m WHERE account=?1 AND kind='live' AND id=?2",
                params![id, media],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(database)?;
        let (guide, listed) = row.ok_or("not_found")?;
        Ok((!listed).then(|| guide.unwrap_or_else(|| format!("stream:{media}"))))
    }

    pub(crate) fn save_short_guide(
        &self,
        id: i64,
        media: &str,
        channel: &str,
        programmes: &[Programme],
    ) -> Result<()> {
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        tx.execute(
            "DELETE FROM programmes WHERE account=?1 AND (channel=?2 OR stop<unixepoch()-86400)",
            params![id, channel],
        )
        .map_err(database)?;
        insert(&tx, id, programmes)?;
        tx.execute(
            "UPDATE media SET guide=?3 WHERE account=?1 AND kind='live' AND id=?2",
            params![id, media, fold(channel)],
        )
        .map_err(database)?;
        tx.commit().map_err(database)
    }

    /// Current and next programmes for up to 120 channels. Skips channels without data.
    pub(crate) fn on_air(&self, id: i64, media: &[String]) -> Result<Vec<OnAir>> {
        if media.len() > 120 {
            return Err("invalid");
        }
        let db = self.connect()?;
        let mut query = db
            .prepare(&format!(
                "SELECT start,stop,title,NULL FROM programmes WHERE (account,channel)={CHANNEL} AND stop>unixepoch() ORDER BY start LIMIT 2"
            ))
            .map_err(database)?;
        let mut result = Vec::new();
        for item in media {
            let items = query
                .query_map(params![id, item], broadcast)
                .map_err(database)?
                .collect::<rusqlite::Result<Vec<_>>>()
                .map_err(database)?;
            if !items.is_empty() {
                result.push(OnAir {
                    id: item.clone(),
                    items,
                });
            }
        }
        Ok(result)
    }

    /// Every stored programme of a channel that has not ended.
    pub(crate) fn schedule(&self, id: i64, media: &str) -> Result<Vec<Broadcast>> {
        self.connect()?
            .prepare(&format!(
                "SELECT start,stop,title,description FROM programmes WHERE (account,channel)={CHANNEL} AND stop>unixepoch() ORDER BY start LIMIT 200"
            ))
            .map_err(database)?
            .query_map(params![id, media], broadcast)
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)
    }
}

fn insert(db: &rusqlite::Connection, id: i64, programmes: &[Programme]) -> Result<()> {
    let mut statement = db
        .prepare(
            "INSERT OR REPLACE INTO programmes(account,channel,start,stop,title,description)
             VALUES(?,?,?,?,?,?)",
        )
        .map_err(database)?;
    for p in programmes {
        statement
            .execute(params![
                id,
                fold(&p.channel),
                p.start,
                p.stop,
                p.title,
                p.description
            ])
            .map_err(database)?;
    }
    Ok(())
}
