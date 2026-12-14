// SPDX-License-Identifier: GPL-3.0-or-later
//! Local programme guide.

use super::{Result, Store, database, vault};
use htv_core::{
    guide::{Channel, Guide, Programme},
    naming::fold,
    sources::Source,
};
use rusqlite::{Connection, OptionalExtension, Row, TransactionBehavior, params, params_from_iter};
use serde::{Deserialize, Serialize};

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

/// Guide channel used by a catalog channel.
#[derive(Serialize)]
pub(crate) struct Match {
    pub(crate) account: i64,
    pub(crate) channel: String,
    /// Account or playlist that provides the guide.
    pub(crate) source: String,
    pub(crate) name: String,
    /// Chosen by the viewer.
    pub(crate) manual: bool,
    /// False while the source of a correction is disabled.
    pub(crate) active: bool,
}

/// Row of the guide grid.
#[derive(Serialize)]
pub(crate) struct Timetable {
    pub(crate) id: String,
    pub(crate) guide: Option<Match>,
    pub(crate) items: Vec<Broadcast>,
}

/// Guide channel offered to correct a match.
#[derive(Serialize)]
pub(crate) struct Candidate {
    pub(crate) account: i64,
    pub(crate) source: String,
    pub(crate) channel: String,
    pub(crate) name: String,
    /// Title on air, when its programmes are stored.
    pub(crate) current: Option<String>,
}

/// Guide channel chosen by the viewer.
#[derive(Deserialize)]
pub(crate) struct Target {
    pub(crate) account: i64,
    pub(crate) channel: String,
}

/// A correction always wins, even when it has nothing to show: the viewer said that the
/// automatic match is wrong.
macro_rules! link {
    ($channel:literal) => {
        concat!(
            "SELECT l.account,l.guide,a.name,IFNULL(c.name,l.guide),1,(?1!=0 OR IFNULL(a.active,0)=1)
            FROM guide_links l JOIN accounts a ON a.id=l.account
            LEFT JOIN guide_channels c ON c.account=l.account AND c.id=l.guide
            WHERE l.channel=",
            $channel
        )
    };
}

// Sources of a channel may come with a guide only in some of them.
macro_rules! automatic {
    ($condition:literal) => {
        concat!(
            "SELECT v.account,v.guide,a.name,IFNULL(c.name,v.guide),0,1
            FROM media m JOIN media v USING(account,kind,station)
            JOIN accounts a ON a.id=v.account
            LEFT JOIN guide_channels c ON c.account=v.account AND c.id=v.guide
            WHERE m.kind='live' AND ",
            $condition,
            " AND v.guide IS NOT NULL
            AND EXISTS(SELECT 1 FROM programmes x WHERE x.account=v.account AND x.channel=v.guide)
            ORDER BY v.id!=m.id LIMIT 1"
        )
    };
}

// One statement per library. Joined by OR, they read every channel instead of an index.
const UNIFIED: [&str; 2] = [
    link!("?2"),
    automatic!("m.unified=?2 AND a.active=1 AND ?1=0"),
];
const SINGLE: [&str; 2] = [
    link!("(SELECT unified FROM media WHERE account=?1 AND kind='live' AND id=?2)"),
    automatic!("m.account=?1 AND m.id=?2"),
];

fn matched(db: &Connection, id: i64, media: &str) -> Result<Option<Match>> {
    for sql in if id == 0 { UNIFIED } else { SINGLE } {
        let found = db
            .prepare_cached(sql)
            .map_err(database)?
            .query_row(params![id, media], |r| {
                Ok(Match {
                    account: r.get(0)?,
                    channel: r.get(1)?,
                    source: r.get(2)?,
                    name: r.get(3)?,
                    manual: r.get(4)?,
                    active: r.get(5)?,
                })
            })
            .optional()
            .map_err(database)?;
        if found.is_some() {
            return Ok(found);
        }
    }
    Ok(None)
}

/// Programmes on air between two instants, in order.
fn listings(
    db: &Connection,
    guide: Option<&Match>,
    (from, to): (i64, i64),
    limit: u32,
) -> Result<Vec<Broadcast>> {
    let Some(guide) = guide.filter(|g| g.active) else {
        return Ok(Vec::new());
    };
    db.prepare_cached(
        "SELECT start,stop,title,description FROM programmes
         WHERE account=?1 AND channel=?2 AND stop>?3 AND start<?4 ORDER BY start LIMIT ?5",
    )
    .map_err(database)?
    .query_map(
        params![guide.account, guide.channel, from, to, limit],
        broadcast,
    )
    .map_err(database)?
    .collect::<rusqlite::Result<_>>()
    .map_err(database)
}

fn now(db: &Connection) -> Result<i64> {
    db.query_row("SELECT unixepoch()", [], |r| r.get(0))
        .map_err(database)
}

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
        let mut channels = db
            .prepare(
                "SELECT DISTINCT station,guide FROM media WHERE account=?1 AND kind='live'
                 ORDER BY ordinal",
            )
            .map_err(database)?
            .query_map([id], |r| {
                Ok(Channel {
                    key: r.get(0)?,
                    guide: r.get(1)?,
                    linked: false,
                })
            })
            .map_err(database)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(database)?;
        // Corrections may use channels that no automatic match asks for.
        let linked = db
            .prepare("SELECT DISTINCT guide FROM guide_links WHERE account=?1")
            .map_err(database)?
            .query_map([id], |r| {
                Ok(Channel {
                    key: String::new(),
                    guide: r.get(0)?,
                    linked: true,
                })
            })
            .map_err(database)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(database)?;
        channels.extend(linked);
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

    /// Replace the guide. A file without useful programmes keeps the previous ones, but its
    /// channels can still be linked by hand.
    pub(crate) fn save_guide(&self, id: i64, guide: &Guide) -> Result<u32> {
        if guide.programmes.is_empty() && guide.channels.is_empty() {
            return Err("no_guide");
        }
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        tx.execute("DELETE FROM guide_channels WHERE account=?1", [id])
            .map_err(database)?;
        {
            let mut announced = tx
                .prepare("INSERT INTO guide_channels(account,id,name,search) VALUES(?,?,?,?)")
                .map_err(database)?;
            for c in &guide.channels {
                announced
                    .execute(params![id, c.id, c.name, c.search])
                    .map_err(database)?;
            }
        }
        if guide.programmes.is_empty() {
            tx.commit().map_err(database)?;
            return Ok(0);
        }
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
        let now = now(&db)?;
        let mut result = Vec::new();
        for item in media {
            let guide = matched(&db, id, item)?;
            let mut items = listings(&db, guide.as_ref(), (now, i64::MAX), 2)?;
            if !items.is_empty() {
                for item in &mut items {
                    item.description = None;
                }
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
        let db = self.connect()?;
        let guide = matched(&db, id, media)?;
        listings(&db, guide.as_ref(), (now(&db)?, i64::MAX), 200)
    }

    /// Rows of the guide grid for up to 120 channels, including those without data.
    pub(crate) fn timetable(
        &self,
        id: i64,
        media: Vec<String>,
        from: i64,
        to: i64,
    ) -> Result<Vec<Timetable>> {
        if media.len() > 120 || from >= to {
            return Err("invalid");
        }
        let mut db = self.connect()?;
        // An import may replace the guide between two rows.
        let tx = db.transaction().map_err(database)?;
        media
            .into_iter()
            .map(|channel| {
                let guide = matched(&tx, id, &channel)?;
                let mut items = listings(&tx, guide.as_ref(), (from, to), 500)?;
                for text in items.iter_mut().filter_map(|p| p.description.as_mut()) {
                    // The grid shows two lines. The player has the whole text.
                    if let Some((end, _)) = text.char_indices().nth(240) {
                        text.truncate(end);
                        text.push('…');
                    }
                }
                Ok(Timetable {
                    id: channel,
                    guide,
                    items,
                })
            })
            .collect()
    }

    /// Guide channels of the active sources whose names contain every word, best first.
    pub(crate) fn guide_channels(&self, query: &str) -> Result<Vec<Candidate>> {
        let query = fold(query);
        let mut values = vec![query.clone()];
        let mut words = String::new();
        for word in query.split_whitespace().take(8) {
            values.push(word.to_owned());
            words.push_str(&format!(" AND instr(c.search,?{})>0", values.len()));
        }
        self.connect()?
            .prepare(&format!(
                "SELECT f.account,f.source,f.id,f.name,(SELECT title FROM programmes p
                    WHERE p.account=f.account AND p.channel=f.id
                    AND p.start<=unixepoch() AND p.stop>unixepoch() LIMIT 1)
                 FROM (SELECT c.account,a.name AS source,c.id,c.name,instr(c.search,?1) AS place
                    FROM guide_channels c JOIN accounts a ON a.id=c.account
                    WHERE a.active=1{words}
                    ORDER BY place!=1,place=0,length(c.name),c.name COLLATE NOCASE,c.account,c.id
                    LIMIT 60) f
                 ORDER BY place!=1,place=0,length(f.name),f.name COLLATE NOCASE,f.account,f.id"
            ))
            .map_err(database)?
            .query_map(params_from_iter(&values), |r| {
                Ok(Candidate {
                    account: r.get(0)?,
                    source: r.get(1)?,
                    channel: r.get(2)?,
                    name: r.get(3)?,
                    current: r.get(4)?,
                })
            })
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)
    }

    /// Correct the guide of a channel, or go back to the automatic match without a target.
    /// Returns whether its programmes are already stored.
    pub(crate) fn link_guide(&self, id: i64, media: &str, target: Option<&Target>) -> Result<bool> {
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        let channel: String = tx
            .query_row(
                "SELECT unified FROM media WHERE kind='live'
                 AND ((?1=0 AND unified=?2) OR (account=?1 AND id=?2)) LIMIT 1",
                params![id, media],
                |r| r.get(0),
            )
            .map_err(database)?;
        let stored = if let Some(Target {
            account,
            channel: guide,
        }) = target
        {
            // Only what an import announced can be linked.
            let updated = tx
                .execute(
                    "INSERT OR REPLACE INTO guide_links(channel,account,guide)
                     SELECT ?1,account,id FROM guide_channels WHERE account=?2 AND id=?3",
                    params![channel, account, guide],
                )
                .map_err(database)?;
            if updated == 0 {
                return Err("not_found");
            }
            tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM programmes WHERE account=?1 AND channel=?2
                 AND stop>unixepoch())",
                params![account, guide],
                |r| r.get(0),
            )
            .map_err(database)?
        } else {
            tx.execute("DELETE FROM guide_links WHERE channel=?1", [channel])
                .map_err(database)?;
            true
        };
        tx.commit().map_err(database)?;
        Ok(stored)
    }

    /// Whether the viewer chose the guide of a channel.
    pub(crate) fn corrected(&self, id: i64, media: &str) -> Result<bool> {
        Ok(matched(&self.connect()?, id, media)?.is_some_and(|m| m.manual))
    }
}

fn insert(db: &Connection, id: i64, programmes: &[Programme]) -> Result<()> {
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
