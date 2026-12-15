// SPDX-License-Identifier: GPL-3.0-or-later
//! Windows desktop snapshots and public catalog projections.

mod activity;
mod browse;
mod derive;
mod guide;
mod library;
mod recommend;
#[cfg(all(test, windows))]
mod tests;
mod vault;

pub(crate) use activity::Scope;
pub(crate) use browse::{Facets, Listing, Page};
pub(crate) use guide::{Broadcast, Candidate, OnAir, Target, Timetable};
pub(crate) use recommend::Shelf;

use derive::{Metadata, derive};
use htv_core::{
    naming,
    sources::{Item, Source},
};
use rusqlite::{Connection, Row, TransactionBehavior, params};
use serde::Serialize;
use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    time::Duration,
};
use url::Url;
use vault::Vault;

type Result<T> = std::result::Result<T, &'static str>;

fn database(error: rusqlite::Error) -> &'static str {
    match error {
        rusqlite::Error::QueryReturnedNoRows => "not_found",
        _ => "database",
    }
}

#[derive(Serialize)]
pub(crate) struct Account {
    pub(crate) id: i64,
    pub(crate) name: String,
    pub(crate) kind: String,
    pub(crate) updated: i64,
    pub(crate) live: u32,
    pub(crate) movie: u32,
    pub(crate) series: u32,
    /// Last successful guide import in Unix seconds, or zero.
    pub(crate) guided: i64,
    pub(crate) active: Option<bool>,
    pub(crate) resources: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Entry {
    pub(crate) metadata: Metadata,
    pub(crate) enriched: bool,
    pub(crate) played: Option<i64>,
    pub(crate) id: String,
    pub(crate) kind: String,
    pub(crate) title: String,
    pub(crate) category: String,
    pub(crate) logo: Option<String>,
    pub(crate) season: Option<u32>,
    pub(crate) episode: Option<u32>,
    pub(crate) description: Option<String>,
    pub(crate) series_id: Option<String>,
    pub(crate) series: Option<String>,
    pub(crate) favorite: bool,
    pub(crate) position: f64,
    pub(crate) duration: f64,
    /// Name exactly as the provider wrote it.
    pub(crate) label: String,
    /// Language of a title (`es`) or country of a channel (`ES`).
    pub(crate) locale: Option<String>,
    pub(crate) year: Option<u16>,
    /// Nominal vertical resolution.
    pub(crate) height: Option<u16>,
    /// Audio languages known so far.
    pub(crate) audio: Vec<String>,
    pub(crate) rating: Option<f64>,
    /// Interchangeable sources of a channel, including this one.
    pub(crate) sources: u32,
}

const ACCOUNTS: &str =
    "SELECT id, name, CASE WHEN addon IS NOT NULL THEN 'stremio' ELSE kind END, updated,
    (SELECT COUNT(*) FROM media WHERE account=a.id AND kind='live'),
    (SELECT COUNT(*) FROM media WHERE account=a.id AND kind='movie'),
    (SELECT COUNT(*) FROM media WHERE account=a.id AND kind='series'), guided, active, addon
    FROM accounts a";

fn account(row: &Row<'_>) -> rusqlite::Result<Account> {
    Ok(Account {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: row.get(2)?,
        updated: row.get(3)?,
        live: row.get(4)?,
        movie: row.get(5)?,
        series: row.get(6)?,
        guided: row.get(7)?,
        active: row.get(8)?,
        resources: row
            .get::<_, Option<String>>(9)?
            .unwrap_or_default()
            .split_terminator(',')
            .map(str::to_owned)
            .collect(),
    })
}

const COLUMNS: &str =
    "m.id, m.kind, m.name, m.category, IFNULL(m.logo,s.logo), m.season, m.episode,
    m.description, m.series_id,
    CASE WHEN m.account!=0 AND m.kind='live' THEN EXISTS(SELECT 1 FROM media v JOIN activity f USING(account,kind,id)
        WHERE v.account=m.account AND v.kind='live' AND v.station=m.station AND f.favorite=1)
        ELSE IFNULL(a.favorite,0) END,
    IFNULL(a.position,0), IFNULL(a.duration,0), s.name, m.metadata, m.enriched, a.played,
    m.title, IFNULL(m.locale,s.locale), IFNULL(m.year,s.year), m.height, m.audio, m.rating,
    CASE WHEN m.account=0 THEN (SELECT COUNT(*) FROM main.media v JOIN accounts p ON p.id=v.account
        WHERE p.active=1 AND v.kind=m.kind AND v.unified=m.id)
        WHEN m.kind='live' THEN (SELECT COUNT(*) FROM media v WHERE v.account=m.account
        AND v.kind='live' AND v.station=m.station) ELSE 1 END";
const JOIN: &str = "FROM media m LEFT JOIN activity a USING(account, kind, id)
    LEFT JOIN media s ON s.account=m.account AND s.kind='series' AND s.id=m.series_id";

/// Closing credits count as watched. Keep in step with `finished` in the page.
const FINISHED: &str = "(a.duration>0 AND a.duration-a.position<=MAX(5,MIN(a.duration*0.04,300)))";

fn entry(row: &Row<'_>) -> rusqlite::Result<Entry> {
    Ok(Entry {
        id: row.get(0)?,
        kind: row.get(1)?,
        title: row.get(2)?,
        category: row.get(3)?,
        logo: row.get(4)?,
        season: row.get(5)?,
        episode: row.get(6)?,
        description: row.get(7)?,
        series_id: row.get(8)?,
        favorite: row.get(9)?,
        position: row.get(10)?,
        duration: row.get(11)?,
        series: row.get(12)?,
        metadata: row
            .get::<_, Option<String>>(13)?
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default(),
        enriched: row.get(14)?,
        played: row.get(15)?,
        label: row.get(16)?,
        locale: row.get(17)?,
        year: row.get(18)?,
        height: row.get(19)?,
        audio: row
            .get::<_, Option<String>>(20)?
            .map(|codes| {
                codes
                    .split('|')
                    .filter(|c| !c.is_empty())
                    .map(str::to_owned)
                    .collect()
            })
            .unwrap_or_default(),
        rating: row.get(21)?,
        sources: row.get(22)?,
    })
}

fn artwork_secrets(source: &Source) -> Vec<String> {
    let mut secrets = vec![source.username.clone(), source.password.clone()];
    if source.kind == "stremio"
        && let Ok(url) = Url::parse(&source.url)
    {
        secrets.extend(
            url.path_segments()
                .into_iter()
                .flatten()
                .filter(|s| s.len() > 12)
                .map(str::to_owned),
        );
    }
    if source.kind == "url"
        && let Ok(url) = Url::parse(&source.url)
    {
        for (key, value) in url.query_pairs() {
            if matches!(
                key.to_ascii_lowercase().as_str(),
                "username" | "password" | "token" | "key" | "auth"
            ) {
                secrets.push(value.into_owned());
            }
        }
    }
    secrets.retain(|term| !term.is_empty());
    secrets
}

fn public_logo(value: Option<&str>, secrets: &[String]) -> Option<String> {
    let url = Url::parse(value?).ok()?;
    let path = percent_encoding::percent_decode_str(url.path())
        .decode_utf8()
        .ok()?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || secrets.iter().any(|secret| path.contains(secret.as_str()))
    {
        return None;
    }
    Some(url.into())
}

fn vault(db: &Connection, id: i64) -> Result<Vault> {
    let blob = db
        .query_row("SELECT vault FROM accounts WHERE id=?1", [id], |r| r.get(0))
        .map_err(database)?;
    Vault::open(blob)
}

/// Details fetched earlier for a title, kept across catalog refreshes.
struct Details {
    title: String,
    metadata: Metadata,
    logo: Option<String>,
    description: Option<String>,
    enriched: bool,
    guide: Option<String>,
}
type Previous = HashMap<(String, String), Details>;

/// Titles with details, and channels with a guide identifier matched by name.
fn previous(db: &Connection, id: i64) -> Result<Previous> {
    let mut query = db
        .prepare(
            "SELECT kind,id,title,metadata,logo,description,enriched,guide FROM media
             WHERE account=?1 AND kind!='episode' AND (guide IS NOT NULL OR enriched=1
                 OR instr(metadata,'\"audios\"')>0)",
        )
        .map_err(database)?;
    let rows = query
        .query_map([id], |r| {
            Ok((
                (r.get(0)?, r.get(1)?),
                Details {
                    title: r.get(2)?,
                    metadata: r
                        .get::<_, Option<String>>(3)?
                        .and_then(|m| serde_json::from_str(&m).ok())
                        .unwrap_or_default(),
                    logo: r.get(4)?,
                    description: r.get(5)?,
                    enriched: r.get(6)?,
                    guide: r.get(7)?,
                },
            ))
        })
        .map_err(database)?;
    rows.collect::<rusqlite::Result<_>>().map_err(database)
}

/// Remove artwork addresses that embed the account.
fn public_metadata(metadata: &mut Metadata, secrets: &[String]) {
    metadata.retain(|key, value| {
        if key == "gallery" {
            *value = value
                .split(' ')
                .filter_map(|url| public_logo(Some(url), secrets))
                .collect::<Vec<_>>()
                .join(" ");
            return !value.is_empty();
        }
        !(key == "backdrop" || key.ends_with(".cover"))
            || public_logo(Some(value), secrets).is_some()
    });
}

fn insert_items(
    db: &Connection,
    id: i64,
    vault: &Vault,
    series: Option<&str>,
    items: &[Item],
    previous: &Previous,
) -> Result<()> {
    let secrets = artwork_secrets(&vault.source);
    let mut statement = db.prepare(
        "INSERT INTO media(account,kind,id,title,search,category,logo,description,series_id,season,episode,ordinal,playback,metadata,added,
             enriched,name,locale,year,rating,height,station,genres,audio,adult,guide)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,unixepoch(?,'auto'),?,?,?,?,?,?,?,?,?,?,?)"
    ).map_err(database)?;
    for (index, item) in items.iter().enumerate() {
        if item.id.is_empty()
            || item.title.trim().is_empty()
            || (series.is_some() != (item.kind == "episode"))
        {
            return Err("invalid");
        }
        let old = previous
            .get(&(item.kind.clone(), item.id.clone()))
            .filter(|old| old.title == item.title);
        let mut metadata = old.map(|old| old.metadata.clone()).unwrap_or_default();
        metadata.extend(item.metadata.clone());
        public_metadata(&mut metadata, &secrets);
        let d = derive(&item.kind, &item.title, &item.category, &metadata);
        let guide = item.guide.as_deref().map(naming::fold);
        statement
            .execute(params![
                id,
                item.kind,
                item.id,
                item.title,
                d.search,
                item.category,
                old.and_then(|old| old.logo.clone())
                    .or_else(|| public_logo(item.logo.as_deref(), &secrets)),
                old.and_then(|old| old.description.clone())
                    .or_else(|| item.description.clone()),
                series,
                item.season,
                item.episode,
                i64::try_from(index).map_err(|_| "invalid")?,
                vault.seal(&item.kind, &item.id, &item.url)?,
                if metadata.is_empty() {
                    None
                } else {
                    Some(serde_json::to_string(&metadata).map_err(|_| "database")?)
                },
                arrival(item),
                // A refreshed series may have new episodes, so its page loads again.
                item.kind == "movie" && old.is_some_and(|old| old.enriched),
                d.name,
                d.locale,
                d.year,
                d.rating,
                d.height,
                d.station,
                d.genres,
                d.audio,
                d.adult,
                guide.or_else(|| old.and_then(|old| old.guide.clone())),
            ])
            .map_err(database)?;
    }
    Ok(())
}

// Xtream dates can be Unix seconds, milliseconds or an ISO date.
fn arrival(item: &Item) -> Option<String> {
    let date = item.metadata.get("added").or_else(|| {
        if item.kind == "series" {
            item.metadata.get("modified")
        } else {
            None
        }
    })?;
    match date.parse::<i64>() {
        Ok(n) if n >= 1_000_000_000_000 => Some((n / 1000).to_string()),
        Ok(n) if n < 1 => None,
        _ => Some(date.clone()),
    }
}

/// Languages already read from the files of a series.
fn episode_tracks(db: &Connection, id: i64, series: &str) -> Result<Previous> {
    db.prepare(
        "SELECT id,title,json_extract(metadata,'$.audios'),json_extract(metadata,'$.subs')
         FROM media WHERE account=?1 AND series_id=?2
         AND json_extract(metadata,'$.audios') IS NOT NULL",
    )
    .map_err(database)?
    .query_map(params![id, series], |r| {
        Ok((
            ("episode".to_owned(), r.get(0)?),
            Details {
                title: r.get(1)?,
                metadata: [("audios", r.get(2)?), ("subs", r.get(3)?)]
                    .into_iter()
                    .filter_map(|(key, value): (_, Option<String>)| Some((key.into(), value?)))
                    .collect(),
                logo: None,
                description: None,
                enriched: false,
                guide: None,
            },
        ))
    })
    .map_err(database)?
    .collect::<rusqlite::Result<_>>()
    .map_err(database)
}

fn episodes(db: &Connection, id: i64, series: &str) -> Result<Vec<Entry>> {
    let sql = format!(
        "SELECT {COLUMNS} {JOIN} WHERE m.account=?1 AND m.series_id=?2
        ORDER BY m.season, m.episode, m.ordinal"
    );
    db.prepare(&sql)
        .map_err(database)?
        .query_map(params![id, series], entry)
        .map_err(database)?
        .collect::<rusqlite::Result<_>>()
        .map_err(database)
}

struct Guest {
    uri: String,
    // Keep the shared in-memory database alive only for this guest session.
    _connection: std::sync::Mutex<Connection>,
}

#[derive(Clone)]
pub(crate) struct Store {
    guest: Option<std::sync::Arc<Guest>>,
    profile: i32,
    file: PathBuf,
}

impl Store {
    pub(crate) fn open(file: &Path) -> Result<Self> {
        if let Some(parent) = file.parent() {
            std::fs::create_dir_all(parent).map_err(|_| "database")?;
        }
        let store = Self {
            file: file.into(),
            profile: 0,
            guest: None,
        };
        let mut db = store.connect()?;
        db.pragma_update(None, "journal_mode", "WAL")
            .map_err(database)?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        let version = tx
            .pragma_query_value(None, "user_version", |row| row.get::<_, u32>(0))
            .map_err(database)?;
        match version {
            0 => tx
                .execute_batch(include_str!("storage/001.sql"))
                .map_err(database)?,
            1..=7 => (),
            _ => return Err("database"),
        }
        if version < 2 {
            tx.execute_batch(include_str!("storage/002.sql"))
                .map_err(database)?;
        }
        if version < 3 {
            tx.execute_batch(include_str!("storage/003.sql"))
                .map_err(database)?;
        }
        if version < 4 {
            tx.execute_batch(include_str!("storage/004.sql"))
                .map_err(database)?;
            derive::backfill(&tx)?;
        }
        if version < 5 {
            tx.execute_batch(include_str!("storage/005.sql"))
                .map_err(database)?;
            library::playlist_episodes(&tx, None)?;
            library::index(&tx, None, None)?;
            library::migrate_activity(&tx)?;
        }
        if version < 6 {
            tx.execute_batch("ALTER TABLE accounts ADD COLUMN addon TEXT; PRAGMA user_version=6;")
                .map_err(database)?;
            if version >= 4 {
                derive::backfill(&tx)?;
            }
        }
        if version < 7 {
            tx.execute_batch(include_str!("storage/007.sql"))
                .map_err(database)?;
        }
        tx.commit().map_err(database)?;
        Ok(store)
    }

    fn connect(&self) -> Result<Connection> {
        let db = Connection::open(&self.file).map_err(database)?;
        db.busy_timeout(Duration::from_secs(10)).map_err(database)?;
        db.pragma_update(None, "foreign_keys", true)
            .map_err(database)?;
        if self.profile != 0 {
            let table = self.activity_table();
            if let Some(guest) = &self.guest {
                db.execute("ATTACH DATABASE ?1 AS guest", [&guest.uri])
                    .map_err(database)?;
            }
            db.execute_batch(&format!(
                "CREATE TEMP VIEW activity AS SELECT rowid,* FROM {table}"
            ))
            .map_err(database)?;
        }
        Ok(db)
    }

    fn activity_table(&self) -> String {
        match self.profile {
            0 => "activity".into(),
            -1 => "guest.activity_data".into(),
            id => format!("activity_{id}"),
        }
    }

    pub(crate) fn for_profile(&self, profile: i32) -> Result<Self> {
        if profile < -1 {
            return Err("invalid");
        }
        let guest = if profile == -1 {
            static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
            let uri = format!(
                "file:htv-guest-{}?mode=memory&cache=shared",
                NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
            );
            let connection = Connection::open(&uri).map_err(database)?;
            connection
                .execute_batch(
                    "CREATE TABLE activity_data(
              account INTEGER NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,
              favorite INTEGER NOT NULL DEFAULT 0,position REAL NOT NULL DEFAULT 0,
              duration REAL NOT NULL DEFAULT 0,played INTEGER,hidden INTEGER NOT NULL DEFAULT 0,
              PRIMARY KEY(account,kind,id)) STRICT;",
                )
                .map_err(database)?;
            Some(std::sync::Arc::new(Guest {
                uri,
                _connection: std::sync::Mutex::new(connection),
            }))
        } else {
            None
        };
        let store = Self {
            guest,
            file: self.file.clone(),
            profile,
        };
        if profile > 0 {
            let table = store.activity_table();
            Connection::open(&self.file)
                .map_err(database)?
                .execute_batch(&format!(
                    "CREATE TABLE IF NOT EXISTS {table} (
              account INTEGER NOT NULL REFERENCES accounts ON DELETE CASCADE,
              kind TEXT NOT NULL,id TEXT NOT NULL,favorite INTEGER NOT NULL DEFAULT 0,
              position REAL NOT NULL DEFAULT 0,duration REAL NOT NULL DEFAULT 0,
              played INTEGER,hidden INTEGER NOT NULL DEFAULT 0,
              PRIMARY KEY(account,kind,id)) STRICT;"
                ))
                .map_err(database)?;
        }
        Ok(store)
    }

    pub(crate) fn collections(&self, safe: bool) -> Result<Vec<serde_json::Value>> {
        let db = self.connect()?;
        db.prepare("WITH films AS (
         SELECT unified,MIN(m.name) AS title,MIN(year) AS year,
          MIN(NULLIF(TRIM(json_extract(metadata,'$.collection')),'')) AS saga,
          MIN(NULLIF(CAST(json_extract(metadata,'$.part') AS INTEGER),0)) AS part,
          MAX(a.active) AS available FROM media m JOIN accounts a ON a.id=m.account
          WHERE m.kind='movie' AND unified IS NOT NULL AND (?1=0 OR adult=0) GROUP BY unified)
         SELECT unified,title,year,saga,part,available FROM films WHERE saga IS NOT NULL
         ORDER BY saga COLLATE NOCASE,part IS NULL,part,year IS NULL,year,title")
        .map_err(database)?.query_map([safe],|r|Ok(serde_json::json!({
           "id":r.get::<_,String>(0)?,"title":r.get::<_,String>(1)?,"year":r.get::<_,Option<i64>>(2)?,
           "saga":r.get::<_,String>(3)?,"part":r.get::<_,Option<i64>>(4)?,"available":r.get::<_,bool>(5)?
        }))).map_err(database)?.collect::<rusqlite::Result<_>>().map_err(database)
    }

    pub(crate) fn list_titles(&self, items: &str, safe: bool) -> Result<Vec<Entry>> {
        let db = self.catalog(0)?;
        db.prepare(&format!("SELECT {COLUMNS} {JOIN}
            JOIN json_each(?1) j ON m.kind=json_extract(j.value,'$.kind') AND m.id=json_extract(j.value,'$.id')
            WHERE m.kind IN ('movie','series') AND (?2=0 OR m.adult=0) ORDER BY j.key"))
          .map_err(database)?.query_map(params![items,safe],entry).map_err(database)?
          .collect::<rusqlite::Result<_>>().map_err(database)
    }

    pub(crate) fn accounts(&self) -> Result<Vec<Account>> {
        self.connect()?
            .prepare(&format!("{ACCOUNTS} WHERE id>0 ORDER BY id"))
            .map_err(database)?
            .query_map([], account)
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)
    }

    pub(crate) fn source(&self, id: i64) -> Result<Source> {
        Ok(vault(&self.connect()?, id)?.source)
    }

    pub(crate) fn save(
        &self,
        id: Option<i64>,
        name: &str,
        source: &Source,
        items: &[Item],
    ) -> Result<Account> {
        self.save_catalog(id, name, source, items, None)
    }

    pub(crate) fn save_catalog(
        &self,
        id: Option<i64>,
        name: &str,
        source: &Source,
        items: &[Item],
        resources: Option<&[String]>,
    ) -> Result<Account> {
        let addon = resources.map(|list| list.join(","));
        let kind = if addon.is_some() {
            "url"
        } else {
            source.kind.as_str()
        };
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 128 {
            return Err("invalid");
        }
        if items.is_empty() && addon.is_none() {
            return Err("empty");
        }
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        let mut same_source = false;
        let mut kept = Previous::new();
        let id = if let Some(id) = id {
            let old = vault(&tx, id)?.source;
            if old.kind != source.kind
                || old.url != source.url
                || old.username != source.username
                || old.password != source.password
            {
                tx.execute(
                    "UPDATE accounts SET vault=?1 WHERE id=?2",
                    params![Vault::create(source)?, id],
                )
                .map_err(database)?;
                tx.execute(
                    "DELETE FROM media WHERE account=?1 AND kind='episode'",
                    [id],
                )
                .map_err(database)?;
            } else {
                same_source = true;
                kept = previous(&tx, id)?;
                tx.execute_batch("CREATE TEMP TABLE previous(kind TEXT,id TEXT,added INTEGER,unified TEXT,title TEXT,PRIMARY KEY(kind,id)) WITHOUT ROWID;").map_err(database)?;
                tx.execute("INSERT INTO previous SELECT kind,id,added,unified,title FROM media WHERE account=?1 AND kind!='episode'",[id]).map_err(database)?;
            }
            tx.execute(
                "UPDATE accounts SET name=?1, kind=?2, updated=unixepoch() WHERE id=?3",
                params![name, kind, id],
            )
            .map_err(database)?;
            tx.execute(
                "DELETE FROM media WHERE account=?1 AND kind!='episode'",
                [id],
            )
            .map_err(database)?;
            id
        } else {
            tx.execute(
                "INSERT INTO accounts(name,kind,updated,vault) VALUES(?1,?2,unixepoch(),?3)",
                params![name, kind, Vault::create(source)?],
            )
            .map_err(database)?;
            tx.last_insert_rowid()
        };
        if matches!(source.kind.as_str(), "url" | "file") {
            tx.execute(
                "DELETE FROM media WHERE account=?1 AND kind='episode'",
                [id],
            )
            .map_err(database)?;
        }
        tx.execute(
            "UPDATE accounts SET addon=?2 WHERE id=?1",
            params![id, addon],
        )
        .map_err(database)?;
        insert_items(&tx, id, &vault(&tx, id)?, None, items, &kept)?;
        if matches!(source.kind.as_str(), "url" | "file") {
            library::playlist_episodes(&tx, Some(id))?;
        }
        if same_source {
            // Keep unknown dates unknown for existing titles. Only genuinely new IDs get today's date.
            tx.execute(
                "UPDATE media AS m SET added=CASE
                WHEN EXISTS (SELECT 1 FROM previous p WHERE p.kind=m.kind AND p.id=m.id)
                THEN (SELECT added FROM previous p WHERE p.kind=m.kind AND p.id=m.id)
                ELSE unixepoch() END
                WHERE m.account=?1 AND m.kind IN ('movie','series') AND m.added IS NULL",
                [id],
            )
            .map_err(database)?;
        }
        tx.execute(
            "DELETE FROM media WHERE account=?1 AND kind='episode' AND series_id NOT IN
            (SELECT id FROM media WHERE account=?1 AND kind='series')",
            [id],
        )
        .map_err(database)?;
        if same_source {
            tx.execute(
                "UPDATE media AS m SET unified=p.unified FROM previous p
                WHERE m.account=?1 AND m.kind=p.kind AND m.id=p.id AND m.title=p.title",
                [id],
            )
            .map_err(database)?;
        }
        library::index(&tx, Some(id), None)?;
        let result = tx
            .query_row(&format!("{ACCOUNTS} WHERE id=?1"), [id], account)
            .map_err(database)?;
        tx.commit().map_err(database)?;
        Ok(result)
    }

    pub(crate) fn remove(&self, id: i64) -> Result<()> {
        if self
            .connect()?
            .execute("DELETE FROM accounts WHERE id=?1 AND id>0", [id])
            .map_err(database)?
            == 0
        {
            return Err("not_found");
        }
        Ok(())
    }

    pub(crate) fn episodes(&self, id: i64, series: &str) -> Result<Vec<Entry>> {
        episodes(&self.catalog(id)?, id, series)
    }

    pub(crate) fn title(&self, id: i64, kind: &str, media: &str) -> Result<Entry> {
        self.catalog(id)?
            .query_row(
                &format!("SELECT {COLUMNS} {JOIN} WHERE m.account=?1 AND m.kind=?2 AND m.id=?3"),
                params![id, kind, media],
                entry,
            )
            .map_err(database)
    }

    /// Interchangeable sources of a channel or other editions of a title, this one first.
    /// Sources with a similar resolution come next, the lighter one before the heavier.
    pub(crate) fn variants(&self, id: i64, kind: &str, media: &str) -> Result<Vec<Entry>> {
        if id == 0 {
            return self.unified_variants(kind, media);
        }
        let sql = format!(
            "WITH chosen AS (SELECT account,kind,id,station,year,IFNULL(height,576) AS height,
                json_extract(metadata,'$.tmdb') AS tmdb
                FROM media WHERE account=?1 AND kind=?2 AND id=?3)
             SELECT {COLUMNS} {JOIN} JOIN chosen c ON c.account=m.account AND c.kind=m.kind
             WHERE m.id=c.id OR m.station=c.station OR (m.kind!='live' AND c.tmdb IS NOT NULL
                AND instr(m.metadata,'\"tmdb\":\"'||c.tmdb||'\"')>0)
             ORDER BY m.id!=c.id, ABS(IFNULL(m.height,576)-c.height), m.height, m.ordinal LIMIT 24"
        );
        let rows = self
            .connect()?
            .prepare(&sql)
            .map_err(database)?
            .query_map(params![id, kind, media], entry)
            .map_err(database)?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(database)?;
        if rows.is_empty() {
            return Err("not_found");
        }
        Ok(rows)
    }

    pub(crate) fn save_details(
        &self,
        id: i64,
        kind: &str,
        media: &str,
        mut fields: Metadata,
        items: &[Item],
    ) -> Result<()> {
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        let vault = vault(&tx, id)?;
        let secrets = artwork_secrets(&vault.source);
        let poster = public_logo(fields.remove("poster").as_deref(), &secrets);
        let plot = fields.remove("plot");
        public_metadata(&mut fields, &secrets);
        let updated = tx
            .execute(
                "UPDATE media SET metadata=json_patch(COALESCE(metadata,'{}'),?1),
             logo=COALESCE(?2,logo),description=COALESCE(?3,description),enriched=?4
             WHERE account=?5 AND kind=?6 AND id=?7",
                params![
                    serde_json::to_string(&fields).map_err(|_| "database")?,
                    poster,
                    plot,
                    kind == "movie" || !items.is_empty(),
                    id,
                    kind,
                    media
                ],
            )
            .map_err(database)?;
        if updated == 0 {
            return Err("not_found");
        }
        if kind == "series" && !items.is_empty() {
            let kept = episode_tracks(&tx, id, media)?;
            tx.execute(
                "DELETE FROM media WHERE account=?1 AND series_id=?2",
                params![id, media],
            )
            .map_err(database)?;
            insert_items(&tx, id, &vault, Some(media), items, &kept)?;
            library::index(&tx, Some(id), Some(media))?;
        }
        derive::update(&tx, id, kind, media)?;
        tx.commit().map_err(database)
    }

    /// Remember the languages found in the file. A series collects those of its episodes.
    /// Other fields only fill the gaps left by the provider.
    pub(crate) fn save_tracks(
        &self,
        id: i64,
        kind: &str,
        media: &str,
        audio: &str,
        subtitles: &str,
        fields: Metadata,
    ) -> Result<()> {
        if !matches!(kind, "movie" | "episode") || audio.len().max(subtitles.len()) > 1024 {
            return Err("invalid");
        }
        let audio = naming::languages(audio).join(",");
        let subtitles = naming::languages(subtitles).join(",");
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        let series: Option<String> = tx
            .query_row(
                "SELECT series_id FROM media WHERE account=?1 AND kind=?2 AND id=?3",
                params![id, kind, media],
                |r| r.get(0),
            )
            .map_err(database)?;
        let merge = |kind: &str, media: &str, union: bool| -> Result<()> {
            let saved: Option<String> = tx
                .query_row(
                    "SELECT metadata FROM media WHERE account=?1 AND kind=?2 AND id=?3",
                    params![id, kind, media],
                    |r| r.get(0),
                )
                .map_err(database)?;
            let mut metadata: Metadata = saved
                .and_then(|m| serde_json::from_str(&m).ok())
                .unwrap_or_default();
            for (key, codes) in [("audios", &audio), ("subs", &subtitles)] {
                let mut list = codes.clone();
                if union && let Some(old) = metadata.get(key) {
                    list = naming::languages(&format!("{old},{codes}")).join(",");
                }
                metadata.insert(key.into(), list);
            }
            if !union {
                for (key, value) in &fields {
                    metadata.entry(key.clone()).or_insert_with(|| value.clone());
                }
            }
            let metadata = serde_json::to_string(&metadata).map_err(|_| "database")?;
            tx.execute(
                "UPDATE media SET metadata=?4 WHERE account=?1 AND kind=?2 AND id=?3",
                params![id, kind, media, metadata],
            )
            .map_err(database)?;
            derive::update(&tx, id, kind, media)
        };
        merge(kind, media, false)?;
        if let Some(series) = series {
            merge("series", &series, true)?;
        }
        tx.commit().map_err(database)
    }

    /// Resolve all live variants from one consistent snapshot. A damaged vault
    /// should not prevent playback through another provider.
    pub(crate) fn live_sources(&self, media: &str) -> Result<(Vec<Entry>, Vec<String>)> {
        let mut db = self.connect()?;
        let tx = db.transaction().map_err(database)?;
        let mut query = tx
            .prepare(&format!(
                "SELECT {COLUMNS},m.account,p.name,m.playback {JOIN}
            JOIN accounts p ON p.id=m.account WHERE m.kind='live' AND m.unified=?1
            AND p.active=1 ORDER BY m.account,m.ordinal"
            ))
            .map_err(database)?;
        let mut rows = query.query([media]).map_err(database)?;
        let mut vaults = HashMap::new();
        let mut items = Vec::new();
        let mut urls = Vec::new();
        while let Some(row) = rows.next().map_err(database)? {
            let mut item = entry(row).map_err(database)?;
            let account: i64 = row.get(23).map_err(database)?;
            let name: String = row.get(24).map_err(database)?;
            let sealed = row.get(25).map_err(database)?;
            let Some(provider) = vaults
                .entry(account)
                .or_insert_with(|| vault(&tx, account).ok())
            else {
                continue;
            };
            let Ok(url) = provider.reveal("live", &item.id, sealed) else {
                continue;
            };
            item.id = format!("{account}:{}", item.id);
            item.label = format!("{name} · {}", item.label);
            items.push(item);
            urls.push(url);
        }
        if urls.is_empty() {
            return Err(if vaults.is_empty() {
                "not_found"
            } else {
                "credentials"
            });
        }
        Ok((items, urls))
    }

    /// Playback addresses. They stay on this side of the IPC boundary.
    pub(crate) fn urls(&self, id: i64, kind: &str, media: &[&str]) -> Result<Vec<String>> {
        let mut db = self.connect()?;
        let tx = db.transaction().map_err(database)?;
        let vault = vault(&tx, id)?;
        let mut query = tx
            .prepare("SELECT playback FROM media WHERE account=?1 AND kind=?2 AND id=?3")
            .map_err(database)?;
        media
            .iter()
            .map(|media| {
                let sealed = query
                    .query_row(params![id, kind, media], |r| r.get(0))
                    .map_err(database)?;
                // Playlists seal on-demand files before the episode index is built.
                let sealed_kind = if kind == "episode" && vault.source.kind != "xtream" {
                    "movie"
                } else {
                    kind
                };
                vault.reveal(sealed_kind, media, sealed)
            })
            .collect()
    }
}
