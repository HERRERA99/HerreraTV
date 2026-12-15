// SPDX-License-Identifier: GPL-3.0-or-later
//! Unified catalog keys are independent of provider IDs and playback URLs.
use super::{Account, COLUMNS, Entry, JOIN, Metadata, Result, Store, database, derive, entry};
use htv_core::naming;
use rusqlite::{Connection, TransactionBehavior, params};
use std::collections::HashMap;

/// M3U imports expose on-demand files as movies. An explicit season/episode
/// number lets us build a series while retaining each original file and vault ID.
pub(super) fn playlist_episodes(db: &Connection, account: Option<i64>) -> Result<()> {
    let mut list = db
        .prepare(
            "SELECT m.account,m.id,m.title,m.category FROM media m
        JOIN accounts a ON m.account=a.id WHERE a.kind!='xtream' AND m.kind='movie'
        AND (?1 IS NULL OR m.account=?1)",
        )
        .map_err(database)?;
    let mut episodes = Vec::new();
    let rows = list
        .query_map([account], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
            ))
        })
        .map_err(database)?;
    for row in rows {
        let (source, id, title, category) = row.map_err(database)?;
        if let Some((show, season, number, _)) = naming::episode_parts(&title)
            && !show.is_empty()
        {
            episodes.push((
                source,
                id,
                show.to_owned(),
                season,
                number,
                naming::episode(&title),
                category,
            ));
        }
    }
    let mut parent = db
        .prepare(
            "INSERT OR IGNORE INTO media(account,kind,id,title,search,category,logo,ordinal,
        playback,name,locale,year,station,genres,audio,adult,enriched)
        SELECT account,'series',?3,?4,?5,category,logo,ordinal,X'',?6,?7,?8,?9,?10,?11,adult,1
        FROM media WHERE account=?1 AND kind='movie' AND id=?2",
        )
        .map_err(database)?;
    let mut convert = db
        .prepare(
            "UPDATE media SET kind='episode',series_id=?3,season=?4,episode=?5,name=?6
        WHERE account=?1 AND kind='movie' AND id=?2",
        )
        .map_err(database)?;
    for (source, id, show, season, number, name, category) in episodes {
        let d = derive("series", &show, &category, &Metadata::new());
        let key = format!("m3u:{}", d.station);
        parent
            .execute(params![
                source, id, key, show, d.search, d.name, d.locale, d.year, d.station, d.genres,
                d.audio
            ])
            .map_err(database)?;
        convert
            .execute(params![source, id, key, season, number, name])
            .map_err(database)?;
    }
    if account.is_none() {
        db.execute(
            "UPDATE main.activity AS a SET kind='episode' WHERE kind='movie' AND EXISTS(
            SELECT 1 FROM media m JOIN accounts p ON p.id=m.account WHERE p.kind!='xtream'
            AND m.kind='episode' AND m.account=a.account AND m.id=a.id)",
            [],
        )
        .map_err(database)?;
    }
    Ok(())
}

// A provider's own IDs are local. Only shared identifiers may join different
// spellings, and conflicting film IDs keep otherwise identical labels apart.
fn match_titles(db: &Connection) -> Result<()> {
    let mut query=db.prepare(
        "SELECT rowid,kind,unified,CASE
            WHEN station IN ('',':') OR name LIKE '#%' THEN 'source:'||account||':'||id
            WHEN kind='live' THEN 'channel:'||station
            ELSE 'title:'||rtrim(station,'0123456789')||ifnull(year,'') END,
         CASE WHEN kind='live' THEN CASE WHEN length(guide)>1 AND guide NOT LIKE 'stream:%'
             THEN 'guide:'||guide END
         WHEN CAST(json_extract(metadata,'$.tmdb') AS INTEGER)>0 THEN 'tmdb:'||json_extract(metadata,'$.tmdb')
         WHEN json_extract(metadata,'$.imdb') GLOB 'tt[0-9]*' THEN 'imdb:'||json_extract(metadata,'$.imdb') END
         FROM media WHERE kind!='episode' ORDER BY unified IS NULL,account,ordinal"
    ).map_err(database)?;
    let mut previous_labels = HashMap::<(String, String), String>::new();
    let mut aliases = HashMap::<String, String>::new();
    let mut identifiers = HashMap::<String, String>::new();
    let mut updates = Vec::new();
    let mut rows = query.query([]).map_err(database)?;
    while let Some(row) = rows.next().map_err(database)? {
        let kind: String = row.get(1).map_err(database)?;
        let saved: Option<String> = row.get(2).map_err(database)?;
        let label: String = row.get(3).map_err(database)?;
        let external: Option<String> = row.get(4).map_err(database)?;
        // Preserve the key already used by viewing history when a cleanup rule changes.
        if let Some(prior) = &saved
            && prior != &label
        {
            previous_labels
                .entry((kind.clone(), label.clone()))
                .or_insert_with(|| prior.clone());
        }
        let mut key = saved
            .clone()
            .or_else(|| previous_labels.get(&(kind.clone(), label.clone())).cloned())
            .unwrap_or_else(|| label.clone());
        if let Some(code) = external {
            let alias = format!("{kind}:{code}");
            if saved.is_none() {
                if let Some(found) = aliases.get(&alias) {
                    key.clone_from(found);
                } else if kind != "live"
                    && identifiers
                        .get(&format!("{kind}:{label}"))
                        .is_some_and(|prior| {
                            prior != &code && prior.split(':').next() == code.split(':').next()
                        })
                {
                    key = alias.clone();
                }
            }
            identifiers.insert(format!("{kind}:{key}"), code);
            aliases.insert(alias, key.clone());
        }
        if saved.is_none() {
            updates.push((row.get::<_, i64>(0).map_err(database)?, key));
        }
    }
    let mut update = db
        .prepare("UPDATE media SET unified=?2 WHERE rowid=?1")
        .map_err(database)?;
    for (row, key) in updates {
        update.execute(params![row, key]).map_err(database)?;
    }
    Ok(())
}

pub(super) fn index(db: &Connection, account: Option<i64>, series: Option<&str>) -> Result<()> {
    if series.is_none() {
        match_titles(db)?;
    }
    db.execute(
        "UPDATE media AS e SET parent=s.unified, unified=CASE
         WHEN e.episode IS NOT NULL AND e.season IS NOT NULL
         THEN json_array(s.unified,e.season,e.episode)
         ELSE json_array(e.account,e.id) END
         FROM media s WHERE e.kind='episode' AND s.kind='series'
         AND s.account=e.account AND s.id=e.series_id
         AND (?1 IS NULL OR e.account=?1) AND (?2 IS NULL OR e.series_id=?2)",
        params![account, series],
    )
    .map_err(database)?;
    Ok(())
}

pub(super) fn migrate_activity(db: &Connection) -> Result<()> {
    // Merge favorites independently from the most recent playback checkpoint.
    db.execute_batch(
        "INSERT INTO activity(account,kind,id,favorite,position,duration,played,hidden)
         SELECT 0,kind,unified,saved,position,duration,played,hidden FROM (
             SELECT m.kind,m.unified,a.position,a.duration,a.played,a.hidden,
                 MAX(a.favorite) OVER (PARTITION BY m.kind,m.unified) AS saved,
                 ROW_NUMBER() OVER (PARTITION BY m.kind,m.unified
                     ORDER BY a.played DESC,a.position DESC,a.account,a.id) AS preference
             FROM activity a JOIN media m USING(account,kind,id) WHERE m.unified IS NOT NULL
         ) WHERE preference=1;
        DELETE FROM activity AS a WHERE account>0 AND EXISTS(
            SELECT 1 FROM media m WHERE m.account=a.account AND m.kind=a.kind AND m.id=a.id
            AND m.unified IS NOT NULL);",
    )
    .map_err(database)
}

impl Store {
    /// Active add-ons with a resource, or all of them when it is empty.
    pub(crate) fn addons(&self, resource: &str) -> Result<Vec<i64>> {
        self.connect()?
            .prepare("SELECT id FROM accounts WHERE active=1 AND instr(addon,?1)>0 ORDER BY id")
            .map_err(database)?
            .query_map([resource], |r| r.get(0))
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)
    }

    pub(super) fn catalog(&self, id: i64) -> Result<Connection> {
        let db = self.connect()?;
        if id == 0 {
            db.execute_batch(include_str!("library.sql"))
                .map_err(database)?;
        }
        Ok(db)
    }

    pub(crate) fn initialize_accounts(&self, selected: Option<i64>) -> Result<Vec<Account>> {
        let db = self.connect()?;
        db.execute(
            "UPDATE accounts SET active=(id=COALESCE(
            (SELECT id FROM accounts WHERE id=?1 AND id>0),
            (SELECT MIN(id) FROM accounts WHERE id>0))) WHERE active IS NULL",
            [selected],
        )
        .map_err(database)?;
        self.accounts()
    }

    pub(crate) fn activate(&self, id: i64, active: bool) -> Result<Vec<Account>> {
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        if tx
            .execute(
                "UPDATE accounts SET active=?2 WHERE id=?1 AND id>0",
                params![id, active],
            )
            .map_err(database)?
            == 0
        {
            return Err("not_found");
        }
        tx.commit().map_err(database)?;
        self.accounts()
    }

    pub(crate) fn providers(&self, id: i64, kind: &str, key: &str) -> Result<Vec<(i64, String)>> {
        if id != 0 {
            return Ok(vec![(id, key.to_owned())]);
        }
        self.connect()?
            .prepare(
                "SELECT m.account,m.id FROM media m JOIN accounts p ON p.id=m.account
             WHERE m.kind=?1 AND m.unified=?2 AND p.active=1 ORDER BY m.account,m.ordinal",
            )
            .map_err(database)?
            .query_map(params![kind, key], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)
    }

    pub(crate) fn provider(
        &self,
        id: i64,
        kind: &str,
        key: &str,
        choice: Option<&str>,
    ) -> Result<(i64, String)> {
        self.providers(id, kind, key)?
            .into_iter()
            .find(|(account, media)| {
                choice.is_none_or(|value| value == format!("{account}:{media}"))
            })
            .ok_or("not_found")
    }

    pub(super) fn unified_variants(&self, kind: &str, media: &str) -> Result<Vec<Entry>> {
        let db = self.connect()?;
        let mut query = db
            .prepare(&format!(
                "SELECT {COLUMNS},m.account,p.name {JOIN}
            JOIN accounts p ON p.id=m.account WHERE m.kind=?1 AND m.unified=?2
            AND p.active=1 ORDER BY m.account,m.ordinal"
            ))
            .map_err(database)?;
        query
            .query_map(params![kind, media], |r| {
                let mut item = entry(r)?;
                let account: i64 = r.get(23)?;
                let name: String = r.get(24)?;
                item.id = format!("{account}:{}", item.id);
                item.label = format!("{name} · {}", item.label);
                Ok(item)
            })
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)
    }
}
