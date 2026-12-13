// SPDX-License-Identifier: GPL-3.0-or-later
use super::*;
use std::{
    fs,
    time::{SystemTime, UNIX_EPOCH},
};

struct TestDb(Store);

impl Drop for TestDb {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0.file);
    }
}

fn temporary() -> Result<TestDb> {
    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "time")?
        .as_nanos();
    let path = std::env::temp_dir().join(format!(
        "htv-{}-{:?}-{nonce}.sqlite3",
        std::process::id(),
        std::thread::current().id()
    ));
    Store::open(&path).map(TestDb)
}

fn source() -> Source {
    Source {
        kind: "xtream".into(),
        url: "https://private.invalid:1234".into(),
        username: "test-account-name".into(),
        password: "password-sentinel".into(),
    }
}

fn item(kind: &str, id: &str) -> Item {
    Item {
        id: id.into(),
        kind: kind.into(),
        title: format!("Ficción {id}"),
        category: "A".into(),
        url: format!("https://example.invalid/{kind}/{id}?token=stream-sentinel"),
        logo: Some("https://images.invalid/signed?token=logo-sentinel".into()),
        description: None,
        episode: None,
        season: None,
    }
}

#[test]
fn reject_private_artwork_including_encoded_paths() {
    let mut source = source();
    source.kind = "url".into();
    source.url = "https://provider.invalid/get.php?token=hidden%20value".into();
    let secrets = artwork_secrets(&source);
    for logo in [
        "https://user:pass@provider.invalid/image",
        "https://provider.invalid/hidden%20value/image",
        "https://provider.invalid/password%2Dsentinel/image",
        "https://provider.invalid/image?token=example",
    ] {
        assert!(public_logo(Some(logo), &secrets).is_none());
    }
    assert!(public_logo(Some("https://images.invalid/public.png"), &secrets).is_some());
}

#[test]
fn protected_source_and_playback_survive_reopening_without_leaking_into_ipc_or_disk() -> Result<()>
{
    let db = temporary()?;
    let sample = item("movie", "12");
    let account =
        db.0.save(None, "Home", &source(), std::slice::from_ref(&sample))?;
    let reopened = Store::open(&db.0.file)?;
    assert_eq!(reopened.source(account.id)?.password, source().password);
    assert_eq!(reopened.item(account.id, "movie", "12")?.url, sample.url);
    let page = reopened.browse(account.id, "movie", "", "", 0, 10)?;
    assert!(page.items[0].logo.is_none());
    let ipc = serde_json::to_string(&(account, page)).map_err(|_| "json")?;
    let disk = fs::read(&db.0.file).map_err(|_| "read")?;
    for secret in [
        "test-account-name",
        "sentinel",
        "private.invalid",
        "example.invalid",
    ] {
        assert!(!ipc.contains(secret));
        assert!(
            !disk
                .windows(secret.len())
                .any(|part| part == secret.as_bytes())
        );
    }
    let db_conn = reopened.connect()?;
    db_conn
        .execute("UPDATE media SET id='changed'", [])
        .map_err(database)?;
    assert!(matches!(
        reopened.item(1, "movie", "changed"),
        Err("credentials")
    ));
    Ok(())
}

#[test]
fn refresh_is_atomic_with_personal_state_scoped_to_account_and_kind() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let items = [item("live", "1"), item("movie", "1")];
    let first = db.save(None, "First", &source(), &items)?.id;
    let second = db.save(None, "Second", &source(), &items)?.id;
    db.favorite(first, "movie", "1", true)?;
    db.progress(first, "movie", "1", 25., 100.)?;
    db.progress(first, "live", "1", 54., 60.)?;
    assert!(matches!(
        db.save(Some(first), "Empty", &source(), &[]),
        Err("empty")
    ));
    let invalid = [item("live", "3"), item("live", "3")];
    assert!(
        db.save(Some(first), "Corrupt", &source(), &invalid)
            .is_err()
    );
    assert_eq!(db.accounts()?[0].name, "First");
    assert_eq!(db.browse(first, "", "", "", 0, 10)?.total, 2);
    let mut refreshed = items.clone();
    refreshed[1].url.push_str("-new");
    db.save(Some(first), "First", &source(), &refreshed)?;
    assert_eq!(db.item(first, "movie", "1")?.url, refreshed[1].url);
    let favorites = db.browse(first, "favorites", "", "", 0, 5)?;
    assert_eq!(favorites.items.len(), 1);
    assert_eq!(favorites.items[0].position, 25.);
    assert_eq!(db.browse(second, "favorites", "", "", 0, 5)?.total, 0);
    assert_eq!(db.browse(first, "recent", "", "", 0, 5)?.total, 2);
    assert_eq!(
        db.browse(first, "live", "", "", 0, 5)?.items[0].position,
        0.
    );
    db.remove(first)?;
    assert!(matches!(db.item(first, "movie", "1"), Err("not_found")));
    assert_eq!(db.accounts()?.len(), 1);
    assert_eq!(db.browse(second, "movie", "", "", 0, 5)?.total, 1);
    let orphan_count: u32 = db
        .connect()?
        .query_row("SELECT COUNT(*) FROM activity", [], |row| row.get(0))
        .map_err(database)?;
    assert_eq!(orphan_count, 0);
    Ok(())
}

#[test]
fn episodes_order_and_expire_with_the_parent() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let series = [item("series", "9")];
    let id = db.save(None, "Shows", &source(), &series)?.id;
    let mut items = [item("episode", "34"), item("episode", "35")];
    items[0].episode = Some(2);
    items[1].episode = Some(1);
    let result = db.save_episodes(id, "9", &items)?;
    assert_eq!(result[0].id, "35");
    assert_eq!(result[0].series_id.as_deref(), Some("9"));
    db.progress(id, "episode", "35", 20., 220.)?;
    db.save(Some(id), "Shows", &source(), &series)?;
    assert_eq!(db.episodes(id, "9")?.len(), 2);
    assert_eq!(
        db.browse(id, "recent", "", "", 0, 5)?.items[0].position,
        20.
    );
    assert_eq!(db.browse(id, "", "", "", 0, 5)?.total, 1);
    db.save(Some(id), "Shows", &source(), &[item("series", "10")])?;
    assert!(db.episodes(id, "9")?.is_empty());
    Ok(())
}

#[test]
fn browsing_normalizes_accents_and_uses_literal_input() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let items = [item("movie", "1"), item("movie", "2"), item("movie", "3")];
    let id = db.save(None, "Tests", &source(), &items)?.id;
    let result = db.browse(id, "movie", "A", "FICCION", 1, 1)?;
    assert_eq!(result.total, 3);
    assert_eq!(result.items.len(), 1);
    assert_eq!(result.items[0].id, "2");
    assert_eq!(result.categories, ["A"]);
    assert_eq!(db.browse(id, "movie", "", "%", 0, 5)?.total, 0);
    assert_eq!(db.browse(id, "movie", "' OR 1=1 --", "", 0, 5)?.total, 0);
    Ok(())
}

#[test]
#[ignore = "large synthetic catalog smoke test"]
fn large_catalog_preserves_order_and_search() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let items = (0..50_000)
        .map(|id| item("live", &id.to_string()))
        .collect::<Vec<_>>();
    let id = db.save(None, "Large", &source(), &items)?.id;
    let end = db.browse(id, "live", "", "", 49_990, 50)?;
    assert_eq!(end.items.len(), 10);
    assert_eq!(end.items[9].id, "49999");
    let search = db.browse(id, "", "", "FICCION 49999", 0, 25)?;
    assert_eq!(search.total, 1);
    assert_eq!(search.items[0].title, "Ficción 49999");
    Ok(())
}

#[test]
fn reject_future_schema_without_replacing_data() -> Result<()> {
    let db = temporary()?;
    db.0.connect()?
        .pragma_update(None, "user_version", 100)
        .map_err(database)?;
    assert!(matches!(Store::open(&db.0.file), Err("database")));
    Ok(())
}
