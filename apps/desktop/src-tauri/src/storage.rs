// SPDX-License-Identifier: GPL-3.0-or-later
//! Windows desktop snapshots. Only Account, Page and Entry cross IPC.

#[cfg(all(test, windows))]
mod tests;
mod vault;

use htv_core::sources::{Item, Source};
use rusqlite::{Connection, Row, TransactionBehavior, params};
use serde::Serialize;
use std::{
    path::{Path, PathBuf},
    time::Duration,
};
use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};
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
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Entry {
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
}

#[derive(Serialize)]
pub(crate) struct Page {
    pub(crate) items: Vec<Entry>,
    pub(crate) total: u32,
    pub(crate) categories: Vec<String>,
}

const ACCOUNTS: &str = "SELECT id, name, kind, updated,
    (SELECT COUNT(*) FROM media WHERE account=a.id AND kind='live'),
    (SELECT COUNT(*) FROM media WHERE account=a.id AND kind='movie'),
    (SELECT COUNT(*) FROM media WHERE account=a.id AND kind='series')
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
    })
}

const COLUMNS: &str = "m.id, m.kind, m.title, m.category, IFNULL(m.logo,s.logo), m.season, m.episode,
    m.description, m.series_id, IFNULL(a.favorite,0), IFNULL(a.position,0), IFNULL(a.duration,0), s.title";
const JOIN: &str = "FROM media m LEFT JOIN activity a USING(account, kind, id)
    LEFT JOIN media s ON s.account=m.account AND s.kind='series' AND s.id=m.series_id";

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
    })
}

fn fold(value: &str) -> String {
    value
        .trim()
        .nfd()
        .filter(|c| !is_combining_mark(*c))
        .flat_map(char::to_lowercase)
        .collect()
}

fn artwork_secrets(source: &Source) -> Vec<String> {
    let mut secrets = vec![source.username.clone(), source.password.clone()];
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

fn insert_items(
    db: &Connection,
    id: i64,
    vault: &Vault,
    series: Option<&str>,
    items: &[Item],
) -> Result<()> {
    let secrets = artwork_secrets(&vault.source);
    let mut statement = db.prepare(
        "INSERT INTO media(account,kind,id,title,search,category,logo,description,series_id,season,episode,ordinal,playback)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)"
    ).map_err(database)?;
    for (index, item) in items.iter().enumerate() {
        if item.id.is_empty()
            || item.title.trim().is_empty()
            || (series.is_some() != (item.kind == "episode"))
        {
            return Err("invalid");
        }
        statement
            .execute(params![
                id,
                item.kind,
                item.id,
                item.title,
                fold(&item.title),
                item.category,
                public_logo(item.logo.as_deref(), &secrets),
                item.description,
                series,
                item.season,
                item.episode,
                i64::try_from(index).map_err(|_| "invalid")?,
                vault.seal(&item.kind, &item.id, &item.url)?
            ])
            .map_err(database)?;
    }
    Ok(())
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

#[derive(Clone)]
pub(crate) struct Store {
    file: PathBuf,
}

impl Store {
    pub(crate) fn open(file: &Path) -> Result<Self> {
        if let Some(parent) = file.parent() {
            std::fs::create_dir_all(parent).map_err(|_| "database")?;
        }
        let store = Self { file: file.into() };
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
            1 => (),
            _ => return Err("database"),
        }
        tx.commit().map_err(database)?;
        Ok(store)
    }

    fn connect(&self) -> Result<Connection> {
        let db = Connection::open(&self.file).map_err(database)?;
        db.busy_timeout(Duration::from_secs(10)).map_err(database)?;
        db.pragma_update(None, "foreign_keys", true)
            .map_err(database)?;
        Ok(db)
    }

    pub(crate) fn accounts(&self) -> Result<Vec<Account>> {
        self.connect()?
            .prepare(&format!("{ACCOUNTS} ORDER BY id"))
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
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 128 {
            return Err("invalid");
        }
        if items.is_empty() {
            return Err("empty");
        }
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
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
            }
            tx.execute(
                "UPDATE accounts SET name=?1, kind=?2, updated=unixepoch() WHERE id=?3",
                params![name, source.kind, id],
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
                params![name, source.kind, Vault::create(source)?],
            )
            .map_err(database)?;
            tx.last_insert_rowid()
        };
        insert_items(&tx, id, &vault(&tx, id)?, None, items)?;
        tx.execute(
            "DELETE FROM media WHERE account=?1 AND kind='episode' AND series_id NOT IN
            (SELECT id FROM media WHERE account=?1 AND kind='series')",
            [id],
        )
        .map_err(database)?;
        let result = tx
            .query_row(&format!("{ACCOUNTS} WHERE id=?1"), [id], account)
            .map_err(database)?;
        tx.commit().map_err(database)?;
        Ok(result)
    }

    pub(crate) fn remove(&self, id: i64) -> Result<()> {
        if self
            .connect()?
            .execute("DELETE FROM accounts WHERE id=?1", [id])
            .map_err(database)?
            == 0
        {
            return Err("not_found");
        }
        Ok(())
    }

    pub(crate) fn browse(
        &self,
        id: i64,
        kind: &str,
        category: &str,
        query: &str,
        offset: u32,
        limit: u32,
    ) -> Result<Page> {
        // SQL fragments below are fixed literals. All request values use bound parameters.
        let condition = match kind {
            "" => "m.kind!='episode'",
            "live" => "m.kind='live'",
            "movie" => "m.kind='movie'",
            "series" => "m.kind='series'",
            "favorites" => "a.favorite=1",
            "recent" => "a.played IS NOT NULL AND m.kind!='series'",
            _ => return Err("invalid"),
        };
        let order = if kind == "recent" {
            "a.played DESC"
        } else {
            "m.ordinal"
        };
        let base = format!("{JOIN} WHERE m.account=?1 AND {condition}");
        let filter =
            format!("{base} AND (?2='' OR m.category=?2) AND (?3='' OR instr(m.search,?3)>0)");
        let query = fold(query);
        let mut db = self.connect()?;
        let tx = db.transaction().map_err(database)?;
        let categories = tx.prepare(&format!("SELECT DISTINCT m.category {base} AND m.category!='' ORDER BY m.category COLLATE NOCASE")).map_err(database)?
            .query_map([id], |r| r.get(0)).map_err(database)?.collect::<rusqlite::Result<_>>().map_err(database)?;
        let total = tx
            .query_row(
                &format!("SELECT COUNT(*) {filter}"),
                params![id, category, query],
                |r| r.get(0),
            )
            .map_err(database)?;
        let items = tx
            .prepare(&format!(
                "SELECT {COLUMNS} {filter} ORDER BY {order}, m.kind, m.id LIMIT ?4 OFFSET ?5"
            ))
            .map_err(database)?
            .query_map(
                params![id, category, query, limit.clamp(1, 500), offset],
                entry,
            )
            .map_err(database)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database)?;
        Ok(Page {
            items,
            total,
            categories,
        })
    }

    pub(crate) fn episodes(&self, id: i64, series: &str) -> Result<Vec<Entry>> {
        episodes(&self.connect()?, id, series)
    }

    pub(crate) fn save_episodes(
        &self,
        id: i64,
        series: &str,
        items: &[Item],
    ) -> Result<Vec<Entry>> {
        if items.is_empty() {
            return Err("empty");
        }
        let mut db = self.connect()?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(database)?;
        tx.query_row(
            "SELECT 1 FROM media WHERE account=?1 AND kind='series' AND id=?2",
            params![id, series],
            |_| Ok(()),
        )
        .map_err(database)?;
        tx.execute(
            "DELETE FROM media WHERE account=?1 AND series_id=?2",
            params![id, series],
        )
        .map_err(database)?;
        insert_items(&tx, id, &vault(&tx, id)?, Some(series), items)?;
        let result = episodes(&tx, id, series)?;
        tx.commit().map_err(database)?;
        Ok(result)
    }

    pub(crate) fn item(&self, id: i64, kind: &str, media: &str) -> Result<Item> {
        let mut db = self.connect()?;
        let tx = db.transaction().map_err(database)?;
        let (row, encrypted) = tx
            .query_row(
                &format!(
                    "SELECT {COLUMNS},m.playback {JOIN}
            WHERE m.account=?1 AND m.kind=?2 AND m.id=?3"
                ),
                params![id, kind, media],
                |r| Ok((entry(r)?, r.get(13)?)),
            )
            .map_err(database)?;
        let url = vault(&tx, id)?.reveal(kind, media, encrypted)?;
        Ok(Item {
            id: row.id,
            kind: row.kind,
            title: row.title,
            category: row.category,
            logo: row.logo,
            description: row.description,
            season: row.season,
            episode: row.episode,
            url,
        })
    }

    pub(crate) fn favorite(&self, id: i64, kind: &str, media: &str, value: bool) -> Result<()> {
        let count = self
            .connect()?
            .execute(
                "INSERT INTO activity(account,kind,id,favorite)
            SELECT account,kind,id,?4 FROM media WHERE account=?1 AND kind=?2 AND id=?3
            ON CONFLICT(account,kind,id) DO UPDATE SET favorite=excluded.favorite",
                params![id, kind, media, value],
            )
            .map_err(database)?;
        if count == 0 {
            return Err("not_found");
        }
        Ok(())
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
            .connect()?
            .execute(
                "INSERT INTO activity(account,kind,id,position,duration,played)
            SELECT account,kind,id,?4,?5,CAST(unixepoch('subsec')*1000 AS INTEGER) FROM media
            WHERE account=?1 AND kind=?2 AND id=?3 AND kind!='series'
            ON CONFLICT(account,kind,id) DO UPDATE SET position=excluded.position,
                duration=excluded.duration,played=excluded.played",
                params![id, kind, media, position, duration],
            )
            .map_err(database)?;
        if count == 0 {
            return Err("not_found");
        }
        Ok(())
    }
}
