// SPDX-License-Identifier: GPL-3.0-or-later
use super::browse::Filters;
use super::*;
use std::{
    fs,
    time::{SystemTime, UNIX_EPOCH},
};

fn browse(
    db: &Store,
    id: i64,
    kind: &str,
    category: &str,
    query: &str,
    offset: u32,
    limit: u32,
) -> Result<Page> {
    db.browse(
        id,
        &Listing {
            kind: kind.into(),
            category: category.into(),
            query: query.into(),
            offset,
            limit,
            ..Default::default()
        },
    )
}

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
        guide: None,
        metadata: Default::default(),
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
    assert_eq!(reopened.urls(account.id, "movie", &["12"])?[0], sample.url);
    let page = browse(&reopened, account.id, "movie", "", "", 0, 10)?;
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
        reopened.urls(1, "movie", &["changed"]),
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
    assert_eq!(browse(db, first, "", "", "", 0, 10)?.total, 2);
    let mut refreshed = items.clone();
    refreshed[1].url.push_str("-new");
    db.save(Some(first), "First", &source(), &refreshed)?;
    assert_eq!(db.urls(first, "movie", &["1"])?[0], refreshed[1].url);
    let favorites = browse(db, first, "favorites", "", "", 0, 5)?;
    assert_eq!(favorites.items.len(), 1);
    assert_eq!(favorites.items[0].position, 25.);
    assert_eq!(browse(db, second, "favorites", "", "", 0, 5)?.total, 0);
    assert_eq!(browse(db, first, "recent", "", "", 0, 5)?.total, 2);
    assert_eq!(
        browse(db, first, "live", "", "", 0, 5)?.items[0].position,
        0.
    );
    db.remove(first)?;
    assert!(matches!(db.urls(first, "movie", &["1"]), Err("not_found")));
    assert_eq!(db.accounts()?.len(), 1);
    assert_eq!(browse(db, second, "movie", "", "", 0, 5)?.total, 1);
    let orphan_count: u32 = db
        .connect()?
        .query_row("SELECT COUNT(*) FROM activity", [], |row| row.get(0))
        .map_err(database)?;
    assert_eq!(orphan_count, 0);
    Ok(())
}

#[test]
fn enriches_a_movie_without_changing_activity_or_playback() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let mut movie = item("movie", "12");
    movie.metadata.insert("year".into(), "2024".into());
    let id = db
        .save(None, "Cinema", &source(), std::slice::from_ref(&movie))?
        .id;
    db.favorite(id, "movie", "12", true)?;
    db.progress(id, "movie", "12", 65., 700.)?;
    db.save_details(
        id,
        "movie",
        "12",
        Metadata::from([
            (
                "backdrop".into(),
                "https://test.invalid/password%2Dsentinel/art.jpg".into(),
            ),
            ("director".into(), "Eva".into()),
            ("plot".into(), "Story".into()),
        ]),
        &[],
    )?;
    let saved = db.title(id, "movie", "12")?;
    assert!(saved.enriched && saved.favorite);
    assert_eq!(saved.position, 65.);
    assert_eq!(saved.description.as_deref(), Some("Story"));
    assert_eq!(saved.metadata["year"], "2024");
    assert_eq!(saved.metadata["director"], "Eva");
    assert!(!saved.metadata.contains_key("backdrop"));
    assert_eq!(db.urls(id, "movie", &["12"])?[0], movie.url);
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
    db.save_details(id, "series", "9", Default::default(), &items)?;
    let result = db.episodes(id, "9")?;
    assert_eq!(result[0].id, "35");
    assert_eq!(result[0].series_id.as_deref(), Some("9"));
    db.progress(id, "episode", "35", 20., 220.)?;
    db.save(Some(id), "Shows", &source(), &series)?;
    assert_eq!(db.episodes(id, "9")?.len(), 2);
    assert_eq!(
        browse(db, id, "recent", "", "", 0, 5)?.items[0].position,
        20.
    );
    assert_eq!(browse(db, id, "", "", "", 0, 5)?.total, 1);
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
    let result = browse(db, id, "movie", "A", "FICCION", 1, 1)?;
    assert_eq!(result.total, 3);
    assert_eq!(result.items.len(), 1);
    assert_eq!(result.items[0].id, "2");
    assert_eq!(result.categories, ["A"]);
    assert_eq!(browse(db, id, "movie", "", "%", 0, 5)?.total, 0);
    assert_eq!(browse(db, id, "movie", "' OR 1=1 --", "", 0, 5)?.total, 0);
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
    let end = browse(db, id, "live", "", "", 49_990, 50)?;
    assert_eq!(end.items.len(), 10);
    assert_eq!(end.items[9].id, "49999");
    let search = browse(db, id, "", "", "FICCION 49999", 0, 25)?;
    assert_eq!(search.total, 1);
    assert_eq!(search.items[0].title, "Ficción 49999");
    let unified = browse(db, 0, "live", "", "FICCION 49999", 0, 25)?;
    assert_eq!(unified.total, 1);
    assert_eq!(unified.items[0].title, "Ficción 49999");
    Ok(())
}

#[test]
fn shelves_use_dates_categories_and_account_scoped_progress() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let mut movies = vec![
        item("movie", "1"),
        item("movie", "2"),
        item("movie", "3"),
        item("series", "1"),
    ];
    movies[0]
        .metadata
        .insert("added".into(), "1720000000000".into());
    movies[1]
        .metadata
        .insert("added".into(), "2025-02-01".into());
    movies[2].category = "Film noir".into();
    movies[3]
        .metadata
        .insert("modified".into(), "1690000000".into());
    let id = db.save(None, "Cinema", &source(), &movies)?.id;
    let page = |kind| browse(db, id, kind, "", "", 0, 18);
    let fresh = page("new-movie")?;
    assert_eq!(fresh.total, 2);
    assert_eq!(fresh.items[0].id, "2");
    assert_eq!(page("new-series")?.total, 1);
    let groups = db.category_rows(
        id,
        &[
            ("movie".into(), "Film noir".into()),
            ("series".into(), "A".into()),
        ],
        true,
    )?;
    assert_eq!(groups[0][0].id, "3");
    assert_eq!(groups[1][0].kind, "series");
    movies.push(item("movie", "4"));
    db.save(Some(id), "Cinema", &source(), &movies)?;
    assert_eq!(page("new-movie")?.total, 3);
    db.save(Some(id), "Cinema", &source(), &movies)?;
    assert_eq!(page("new-movie")?.total, 3);
    let other = db.save(None, "Other", &source(), &movies)?.id;
    db.save_details(
        id,
        "series",
        "1",
        Default::default(),
        &[item("episode", "1"), item("episode", "2")],
    )?;
    db.progress(id, "movie", "1", 25., 100.)?;
    db.progress(id, "movie", "2", 99., 100.)?;
    db.progress(id, "movie", "3", 3., 100.)?;
    db.progress(id, "episode", "1", 25., 100.)?;
    db.progress(id, "episode", "2", 40., 100.)?;
    assert_eq!(page("continue")?.total, 2);
    for (only, total) in [("", 5), ("movie", 3), ("series", 2), ("live", 0)] {
        let filters = Filters {
            only: only.into(),
            ..Default::default()
        };
        let listing = Listing {
            kind: "recent".into(),
            limit: 9,
            filters,
            ..Default::default()
        };
        assert_eq!(db.browse(id, &listing)?.total, total);
    }
    assert_eq!(page("continue-series")?.items[0].id, "2");
    assert_eq!(page("continue-movie")?.items[0].id, "1");
    db.progress(id, "episode", "2", 100., 100.)?;
    assert_eq!(page("continue-series")?.total, 0);
    assert_eq!(browse(db, other, "continue", "", "", 0, 18)?.total, 0);
    Ok(())
}

#[test]
fn upgrades_existing_movies_without_reimporting_the_account() -> Result<()> {
    let db = temporary()?;
    let mut movie = item("movie", "12");
    movie.title = "ES: Niebla (2019)".into();
    let divider = Item {
        title: "===== TDT =====".into(),
        ..item("live", "1")
    };
    let id =
        db.0.save(None, "Cinema", &source(), &[movie.clone(), divider])?
            .id;
    db.0.progress(id, "movie", "12", 34., 120.)?;
    db.0.favorite(id, "movie", "12", true)?;
    // Reproduce the previous schema with an encrypted account and playback URL.
    db.0.connect()?
        .execute_batch(
            "DROP INDEX variants;
         DROP INDEX siblings;
         ALTER TABLE media DROP COLUMN unified;
         ALTER TABLE media DROP COLUMN parent;
         ALTER TABLE accounts DROP COLUMN addon;
         ALTER TABLE accounts DROP COLUMN active;
         DELETE FROM accounts WHERE id=0;
         DROP TABLE guide_links;
         DROP TABLE guide_channels;
         DROP TABLE programmes;
         DROP INDEX stations;
         ALTER TABLE accounts DROP COLUMN guide;
         ALTER TABLE accounts DROP COLUMN guided;
         ALTER TABLE activity DROP COLUMN hidden;
         ALTER TABLE media DROP COLUMN name;
         ALTER TABLE media DROP COLUMN locale;
         ALTER TABLE media DROP COLUMN year;
         ALTER TABLE media DROP COLUMN rating;
         ALTER TABLE media DROP COLUMN height;
         ALTER TABLE media DROP COLUMN station;
         ALTER TABLE media DROP COLUMN genres;
         ALTER TABLE media DROP COLUMN audio;
         ALTER TABLE media DROP COLUMN adult;
         ALTER TABLE media DROP COLUMN guide;
         DROP INDEX arrivals;
         DROP INDEX watching;
         ALTER TABLE media DROP COLUMN added;
         ALTER TABLE media DROP COLUMN metadata;
         ALTER TABLE media DROP COLUMN enriched;
         PRAGMA user_version=1;",
        )
        .map_err(database)?;
    let upgraded = Store::open(&db.0.file)?;
    let entry = upgraded.title(id, "movie", "12")?;
    assert!(entry.metadata.is_empty() && !entry.enriched);
    assert_eq!(upgraded.urls(id, "movie", &["12"])?[0], movie.url);
    assert_eq!(entry.title, "Niebla");
    assert_eq!(
        (entry.locale.as_deref(), entry.year),
        (Some("es"), Some(2019))
    );
    assert_eq!(
        upgraded.initialize_accounts(Some(id))?[0].active,
        Some(true)
    );
    let unified = browse(&upgraded, 0, "favorites", "", "", 0, 10)?;
    assert_eq!(unified.items[0].position, 34.);
    assert_eq!(upgraded.accounts()?[0].live, 0);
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

fn named(kind: &str, id: &str, title: &str, category: &str) -> Item {
    Item {
        title: title.into(),
        category: category.into(),
        ..item(kind, id)
    }
}

fn with(mut item: Item, fields: &[(&str, &str)]) -> Item {
    for (key, value) in fields {
        item.metadata.insert((*key).into(), (*value).into());
    }
    item
}

fn ids(entries: &[Entry]) -> Vec<&str> {
    entries.iter().map(|e| e.id.as_str()).collect()
}

#[test]
fn filters_and_sorts_by_values_read_from_labels() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let items = [
        with(
            named("movie", "1", "ES: Zafiro (2024)", "CINE: TERROR"),
            &[("rating", "7.5"), ("cast", "Ana Solé, Luis")],
        ),
        with(
            named("movie", "2", "FR: Âme (2011)", "VOD"),
            &[("rating", "8.5")],
        ),
        with(
            named("movie", "3", "ES: Bosque 4K (1998)", "CINE: DRAMA"),
            &[("rating", "10")],
        ),
        named("movie", "4", "XXX: Privado", "VOD ADULTS"),
        named("series", "9", "Faro", "SERIES ESPAÑA"),
    ];
    let id = db.save(None, "Cinema", &source(), &items)?.id;
    let search = |query: &str, filters: Filters| {
        db.browse(
            id,
            &Listing {
                kind: "movie".into(),
                query: query.into(),
                limit: 50,
                filters,
                ..Default::default()
            },
        )
        .map(|page| {
            page.items
                .into_iter()
                .map(|e| e.id)
                .collect::<Vec<_>>()
                .join(",")
        })
    };
    let none = Filters::default;
    let sort = |sort: &str| Filters {
        sort: sort.into(),
        safe: true,
        ..none()
    };
    assert_eq!(search("", sort("title"))?, "2,3,1");
    assert_eq!(search("", sort("title-desc"))?, "1,3,2");
    assert_eq!(search("", sort("year"))?, "1,2,3");
    assert_eq!(search("", sort("year-asc"))?, "3,2,1");
    // A perfect score from a few votes goes after credible ones.
    assert_eq!(search("", sort("rating"))?, "2,1,3");
    assert_eq!(search("", none())?, "1,2,3,4");
    assert!(search("", sort("ordinal; DROP TABLE media")).is_err());
    let genre = Filters {
        genre: "terror".into(),
        ..none()
    };
    assert_eq!(search("", genre)?, "1");
    let language = Filters {
        language: "es".into(),
        from: Some(1990),
        to: Some(1999),
        height: Some(2160),
        ..none()
    };
    assert_eq!(search("", language)?, "3");
    let rating = Filters {
        rating: Some(8.),
        ..none()
    };
    assert_eq!(search("", rating)?, "2,3");
    assert_eq!(search("solé ana", none())?, "1");
    db.progress(id, "movie", "1", 900., 6000.)?;
    db.watched(id, "movie", "2", None, true)?;
    let state = |state: &str| Filters {
        state: state.into(),
        ..none()
    };
    assert_eq!(search("", state("started"))?, "1");
    assert_eq!(search("", state("seen"))?, "2");
    assert_eq!(search("", state("unseen"))?, "3,4");
    let facets = db.facets(id, "movie", true)?;
    assert_eq!(
        facets.languages,
        [("es".to_owned(), 2), ("fr".to_owned(), 1)]
    );
    assert_eq!(facets.genres.len(), 2);
    assert_eq!(facets.years[0], (2024, 1));
    assert!(facets.rated);
    let found = db.title(id, "movie", "3")?;
    assert_eq!((found.title.as_str(), found.height), ("Bosque", Some(2160)));
    assert_eq!(found.label, "ES: Bosque 4K (1998)");
    Ok(())
}

#[test]
fn groups_channel_sources_and_orders_the_alternatives() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let items = [
        named("live", "1", "ES: LA 1 4K", "TDT"),
        named("live", "2", "ES: LA 1 FHD", "TDT"),
        named("live", "3", "ES: LA 1 HD", "TDT"),
        named("live", "4", "ES: LA 2 HD", "TDT"),
        named("live", "5", "ES: LA 1 FHD BACKUP", "Reserva"),
    ];
    let id = db.save(None, "TV", &source(), &items)?.id;
    let list = |kind: &str, category: &str, query: &str| {
        db.browse(
            id,
            &Listing {
                kind: kind.into(),
                category: category.into(),
                query: query.into(),
                limit: 50,
                filters: Filters {
                    grouped: true,
                    ..Default::default()
                },
                ..Default::default()
            },
        )
    };
    let page = list("live", "", "")?;
    assert_eq!((page.total, page.items[0].sources), (2, 4));
    assert_eq!(ids(&page.items), ["1", "4"]);
    assert_eq!(ids(&list("live", "Reserva", "")?.items), ["5"]);
    assert_eq!(ids(&list("live", "", "la 1 backup")?.items), ["5"]);
    assert_eq!(browse(db, id, "live", "", "", 0, 50)?.total, 5);
    // The same resolution first, then the lighter source before the heavier one.
    assert_eq!(ids(&db.variants(id, "live", "2")?), ["2", "5", "3", "1"]);
    assert!(db.variants(id, "live", "99").is_err());
    db.favorite(id, "live", "3", true)?;
    assert!(list("live", "", "")?.items[0].favorite);
    assert_eq!(ids(&list("favorites", "", "")?.items), ["3"]);
    db.favorite(id, "live", "1", false)?;
    assert_eq!(list("favorites", "", "")?.total, 0);
    Ok(())
}

#[test]
fn continues_with_the_next_episode_until_dismissed() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let series = [named("series", "9", "Faro", "Series")];
    let id = db.save(None, "Shows", &source(), &series)?.id;
    let mut episodes = [
        named("episode", "1", "Faro - S01E01 - Niebla", ""),
        named("episode", "2", "Faro - S01E02", ""),
        named("episode", "3", "Faro - S02E01 - Costa", ""),
    ];
    for (i, e) in episodes.iter_mut().enumerate() {
        e.season = Some(if i == 2 { 2 } else { 1 });
        e.episode = Some(if i == 2 { 1 } else { i as u32 + 1 });
    }
    db.save_details(id, "series", "9", Default::default(), &episodes)?;
    let next = || browse(db, id, "continue", "", "", 0, 9).map(|p| p.items);
    // Credits are left: the episode is over.
    db.progress(id, "episode", "1", 2350., 2400.)?;
    assert_eq!(next()?[0].title, "Episodio 2");
    db.watched(id, "episode", "2", None, true)?;
    assert_eq!(next()?[0].title, "Costa");
    db.dismiss(id, "episode", "3")?;
    assert!(next()?.is_empty());
    db.progress(id, "episode", "3", 60., 2400.)?;
    assert_eq!(next()?[0].position, 60.);
    let state = |state: &str| {
        db.browse(
            id,
            &Listing {
                kind: "series".into(),
                limit: 5,
                filters: Filters {
                    state: state.into(),
                    ..Default::default()
                },
                ..Default::default()
            },
        )
        .map(|page| page.total)
    };
    assert_eq!((state("started")?, state("seen")?), (1, 0));
    db.watched(id, "series", "9", Some(2), true)?;
    assert_eq!((state("started")?, state("seen")?), (0, 1));
    db.watched(id, "series", "9", None, false)?;
    assert_eq!(state("unseen")?, 1);
    Ok(())
}

#[test]
fn clears_history_without_touching_favorites() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let items = [item("movie", "1"), item("movie", "2"), item("live", "1")];
    let id = db.save(None, "Home", &source(), &items)?.id;
    let other = db.save(None, "Other", &source(), &items)?.id;
    for account in [id, other] {
        db.progress(account, "movie", "1", 50., 500.)?;
        db.progress(account, "movie", "2", 50., 500.)?;
        db.progress(account, "live", "1", 0., 0.)?;
        db.favorite(account, "movie", "1", true)?;
    }
    let total = |account| browse(db, account, "recent", "", "", 0, 9).map(|p| p.total);
    let one = Scope::One {
        kind: "movie".into(),
        media: "2".into(),
    };
    assert_eq!(db.clear_history(id, &one)?, 1);
    assert_eq!(total(id)?, 2);
    let live = Scope::Kind {
        kind: "live".into(),
    };
    assert_eq!(db.clear_history(id, &live)?, 1);
    assert_eq!(db.clear_history(id, &Scope::All)?, 1);
    assert_eq!((total(id)?, total(other)?), (0, 3));
    let saved = db.title(id, "movie", "1")?;
    assert!(saved.favorite && saved.position == 0. && saved.played.is_none());
    let invalid = Scope::One {
        kind: "movie".into(),
        media: String::new(),
    };
    assert!(db.clear_history(id, &invalid).is_err());
    Ok(())
}

#[test]
fn keeps_details_languages_and_guide_across_catalog_refreshes() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let mut channel = named("live", "7", "ES: LA 1 HD", "TDT");
    channel.guide = Some("La1.ES".into());
    let items = [
        named("movie", "1", "ES: Niebla (2019)", "CINE"),
        named("series", "9", "Faro", "SERIES"),
        channel,
        named("live", "8", "ES: LA 1 FHD", "TDT"),
        named("live", "6", "ES: NOVA", "TDT"),
    ];
    let id = db.save(None, "Home", &source(), &items)?.id;
    let cover = "https://images.invalid/password-sentinel/cover.jpg";
    let fields = Metadata::from([
        ("director".into(), "Eva".into()),
        ("season.1.cover".into(), cover.into()),
        (
            "gallery".into(),
            format!("https://images.invalid/a.jpg {cover}"),
        ),
    ]);
    db.save_details(id, "movie", "1", fields, &[])?;
    let found = [("width", "1920"), ("director", "Other")]
        .map(|(k, v)| (k.to_owned(), v.to_owned()))
        .into();
    db.save_tracks(id, "movie", "1", "spa,eng,und", "fre", found)?;
    let saved = db.title(id, "movie", "1")?;
    assert_eq!(saved.metadata["width"], "1920");
    assert_eq!(saved.metadata["director"], "Eva");
    assert_eq!(saved.height, Some(1080));
    db.save_details(
        id,
        "series",
        "9",
        Default::default(),
        &[item("episode", "1"), item("episode", "2")],
    )?;
    db.save_tracks(id, "episode", "1", "spa", "", Metadata::new())?;
    db.save_tracks(id, "episode", "2", "jpn", "spa", Metadata::new())?;
    assert!(
        db.save_tracks(id, "live", "7", "spa", "", Metadata::new())
            .is_err()
    );
    let now = 4_000_000_000;
    let programme = |channel: &str, start: i64, title: &str| htv_core::guide::Programme {
        channel: channel.into(),
        start,
        stop: start + 600,
        title: title.into(),
        description: None,
    };
    db.set_guide_url(id, Some("https://guide.invalid/x?token=stream-sentinel"))?;
    let (_, url, channels) = db.guide_request(id)?;
    assert!(url.is_some_and(|u| u.ends_with("stream-sentinel")));
    assert_eq!(channels.len(), 3);
    db.save_guide(
        id,
        &htv_core::guide::Guide {
            programmes: vec![
                programme("la1.es", now, "Cine"),
                programme("la1.es", now - 600, "Noticias"),
                programme("nova", 5, "Pasado"),
            ],
            matches: vec![("ES:nova".into(), "nova".into())],
            channels: Vec::new(),
        },
    )?;
    assert!(db.save_guide(id, &Default::default()).is_err());
    db.save(Some(id), "Home", &source(), &items)?;
    let movie = db.title(id, "movie", "1")?;
    assert!(movie.enriched);
    assert_eq!(movie.audio, ["es", "en"]);
    assert_eq!(movie.metadata["subs"], "fr");
    assert_eq!(movie.metadata["director"], "Eva");
    assert_eq!(movie.metadata["gallery"], "https://images.invalid/a.jpg");
    assert!(!movie.metadata.contains_key("season.1.cover"));
    let series = db.title(id, "series", "9")?;
    assert_eq!(series.audio, ["es", "ja"]);
    assert!(!series.enriched);
    // The other source of the channel shares its guide.
    let air = db.on_air(id, &["8".into(), "6".into()])?;
    assert_eq!(air.len(), 1);
    assert_eq!(air[0].items[0].title, "Noticias");
    assert_eq!(db.schedule(id, "7")?.len(), 2);
    let joined = browse(db, 0, "live", "", "LA 1", 0, 10)?;
    let key = &joined.items[0].id;
    assert_eq!(db.schedule(0, key)?.len(), 2);
    assert_eq!(db.on_air(0, std::slice::from_ref(key))?.len(), 1);
    assert_eq!(db.unlisted(id, "6")?.as_deref(), Some("nova"));
    db.save_short_guide(id, "6", "nova", &[programme("nova", now, "Serie")])?;
    assert_eq!(db.schedule(id, "6")?[0].title, "Serie");
    let disk = fs::read(&db.file).map_err(|_| "read")?;
    assert!(!disk.windows(8).any(|part| part == b"sentinel"));
    Ok(())
}

#[test]
fn recommends_by_taste_without_repeating_or_exposing_adult_titles() -> Result<()> {
    let db = temporary()?;
    let db = &db.0;
    let mut items = Vec::new();
    for i in 0..30 {
        let terror = i % 2 == 0;
        items.push(with(
            named(
                "movie",
                &i.to_string(),
                &format!("ES: Título {i} (2024)"),
                if terror {
                    "CINE: TERROR"
                } else {
                    "CINE: COMEDIA"
                },
            ),
            &[("rating", "7.2")],
        ));
    }
    items.push(named("movie", "90", "FR: Titre (2024)", "CINE: TERROR"));
    items.push(named("movie", "91", "FR: Título 2 (2024)", "CINE: TERROR"));
    items.push(named("movie", "92", "XXX: Terror", "ADULTS TERROR"));
    let id = db.save(None, "Home", &source(), &items)?.id;
    let cold = db.recommend(id, "", 1)?;
    assert!(
        cold.iter()
            .all(|s| s.kind != "for-you" && s.kind != "because")
    );
    assert_eq!(cold[0].kind, "top-movie");
    db.progress(id, "movie", "0", 6000., 6000.)?;
    db.progress(id, "movie", "2", 3000., 6000.)?;
    let shelves = db.recommend(id, "", 1)?;
    assert_eq!(shelves[0].kind, "for-you");
    let terror = shelves[0]
        .items
        .iter()
        .take(8)
        .filter(|e| e.category == "CINE: TERROR")
        .count();
    assert!(terror >= 7, "{terror} of 8");
    let shown = shelves
        .iter()
        .flat_map(|s| ids(&s.items))
        .collect::<Vec<_>>();
    for hidden in ["0", "2", "90", "91", "92"] {
        assert!(!shown.contains(&hidden), "{hidden}");
    }
    let unique = shown.iter().collect::<std::collections::HashSet<_>>();
    assert_eq!(unique.len(), shown.len());
    let similar = db.similar(id, "movie", "0")?;
    assert!(similar.iter().all(|e| e.category == "CINE: TERROR"));
    assert!(!ids(&similar).contains(&"0"));
    Ok(())
}

#[test]
fn unified_library_keeps_variants_and_progress_across_sources() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    let mut ids = Vec::new();
    for n in 1..=3 {
        let key = n.to_string();
        let mut items = vec![
            item("live", &key),
            item("movie", &key),
            item("series", &key),
        ];
        items[0].title = "ES: Canal Uno HD".into();
        items[1].title = "Niebla (2019)".into();
        items[2].title = "Costa (2020)".into();
        if n == 2 {
            items.push(Item {
                title: "Niebla (1999)".into(),
                ..item("movie", "1")
            });
        }
        let id = db.save(None, &key, &source(), &items)?.id;
        ids.push(id);
        let mut episodes = vec![Item {
            season: Some(1),
            episode: Some(1),
            ..item("episode", &key)
        }];
        if n == 2 {
            episodes.push(Item {
                season: Some(1),
                episode: Some(2),
                ..item("episode", "8")
            });
        }
        db.save_details(id, "series", &key, Metadata::new(), &episodes)?;
    }
    let page = |kind| browse(db, 0, kind, "", "", 0, 10);
    assert_eq!(page("live")?.total, 1);
    let channel = &page("live")?.items[0].id;
    let (feeds, urls) = db.live_sources(channel)?;
    assert_eq!(feeds.len(), 3);
    assert_eq!(urls[1], item("live", "2").url);
    assert_eq!(page("movie")?.total, 2);
    assert_eq!(page("series")?.total, 1);
    let series = &page("series")?.items[0].id;
    let episodes = db.episodes(0, series)?;
    assert_eq!(episodes.len(), 2);
    let first = &episodes[0].id;
    assert_eq!(episodes[0].sources, 3);
    let versions = db.variants(0, "episode", first)?;
    assert_eq!(versions.len(), 3);
    assert_eq!(
        db.provider(0, "episode", first, Some(&versions[1].id))?,
        (ids[1], "2".into())
    );
    db.progress(0, "episode", first, 47., 900.)?;
    db.favorite(0, "series", series, true)?;
    db.activate(ids[0], false)?;
    assert_eq!(db.episodes(0, series)?[0].position, 47.);
    assert_eq!(page("favorites")?.total, 1);
    assert_eq!(page("continue")?.items[0].position, 47.);
    assert!(
        db.provider(0, "episode", first, Some(&versions[0].id))
            .is_err()
    );
    db.watched(0, "episode", first, None, true)?;
    assert_eq!(page("continue")?.items[0].episode, Some(2));
    db.activate(ids[0], true)?;
    assert_eq!(db.episodes(0, series)?[0].position, 900.);
    Ok(())
}

#[test]
fn playlist_episodes_are_playable_after_refresh_and_reopen() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    let playlist = Source {
        kind: "file".into(),
        ..source()
    };
    let rows = [
        named("movie", "12", "Costa S01E03 - Fiesta", "Series"),
        named("movie", "15", "Costa S01E03 - Fiesta HD", "Series"),
    ];
    let id = db.save(None, "Playlist", &playlist, &rows)?.id;
    let show = browse(db, 0, "series", "", "", 0, 10)?.items.remove(0);
    let episodes = db.episodes(0, &show.id)?;
    assert_eq!(episodes.len(), 1);
    assert_eq!(episodes[0].sources, 2);
    assert_eq!(db.urls(id, "episode", &["12"])?[0], rows[0].url);
    db.progress(0, "episode", &episodes[0].id, 42., 100.)?;
    db.save(Some(id), "Playlist", &playlist, &rows[1..])?;
    db.activate(id, false)?;
    let reopened = Store::open(&db.file)?;
    assert_eq!(
        reopened.initialize_accounts(Some(id))?[0].active,
        Some(false)
    );
    assert_eq!(browse(&reopened, 0, "series", "", "", 0, 10)?.total, 0);
    reopened.activate(id, true)?;
    let remaining = reopened.episodes(0, &show.id)?;
    assert_eq!(remaining[0].position, 42.);
    assert_eq!(remaining[0].sources, 1);
    Ok(())
}

#[test]
fn shared_metadata_matches_translations_but_separates_conflicting_ids() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    for (title, tmdb) in [("Niebla", "12"), ("Mist", "12"), ("Niebla", "87")] {
        db.save(
            None,
            title,
            &source(),
            &[with(
                named("movie", "1", title, "Movies"),
                &[("tmdb", tmdb)],
            )],
        )?;
    }
    assert_eq!(browse(db, 0, "movie", "", "", 0, 10)?.total, 2);
    assert_eq!(browse(db, 0, "movie", "", "Mist", 0, 10)?.total, 1);
    Ok(())
}

#[test]
fn addons_and_clean_names_preserve_labels_and_activity() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    let addon = Source {
        kind: "stremio".into(),
        url: "https://addon.invalid/private-key/manifest.json".into(),
        ..source()
    };
    let raw = "VOD: ES: Costa (2023) [1080p HEVC]";
    let item = named("movie", "tt123", raw, "Cinema");
    let provider = db.save_catalog(
        None,
        "Demo",
        &addon,
        std::slice::from_ref(&item),
        Some(&["meta".into(), "catalog".into()]),
    )?;
    assert_eq!(provider.kind, "stremio");
    let stream = db.save_catalog(None, "Direct", &addon, &[], Some(&["stream".into()]))?;
    assert_eq!(db.addons("stream")?, [stream.id]);
    assert_eq!(db.addons("")?, [provider.id, stream.id]);
    let row = browse(db, 0, "movie", "", "Costa", 0, 10)?.items.remove(0);
    assert_eq!(row.title, "Costa");
    assert_eq!(row.label, raw);
    assert_eq!(row.height, Some(1080));
    assert_eq!(row.year, Some(2023));
    assert!(!row.enriched);
    db.progress(0, "movie", &row.id, 72., 900.)?;
    db.activate(stream.id, false)?;
    assert!(db.addons("stream")?.is_empty());
    assert_eq!(db.title(0, "movie", &row.id)?.position, 72.);
    assert_eq!(browse(db, 0, "movie", "", "HEVC", 0, 10)?.total, 1);
    Ok(())
}

#[test]
fn upgrade_cleans_existing_labels_without_rekeying_playback() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    let film = named("movie", "12", "VOD: Costa (2024) [4K HEVC]", "Cinema");
    db.save(None, "First", &source(), std::slice::from_ref(&film))?;
    db.connect()?
        .execute_batch(
            "DROP TABLE guide_links;
        DROP TABLE guide_channels;
        ALTER TABLE accounts DROP COLUMN addon;
        UPDATE media SET name=title,unified='old-key';
        PRAGMA user_version=5;",
        )
        .map_err(database)?;
    db.connect()?.execute("INSERT INTO activity(account,kind,id,position,duration) VALUES(0,'movie','old-key',42,300)",[]).map_err(database)?;
    let reopened = Store::open(&db.file)?;
    let movie = reopened.title(0, "movie", "old-key")?;
    assert_eq!(movie.title, "Costa");
    assert_eq!(movie.position, 42.);
    reopened.save(None, "Second", &source(), &[film])?;
    assert_eq!(reopened.title(0, "movie", "old-key")?.sources, 2);
    Ok(())
}

/// Guide with one programme on air per channel. The title is the channel itself.
fn listing_of(channels: &[&str], listed: &[&str]) -> htv_core::guide::Guide {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs() as i64);
    htv_core::guide::Guide {
        programmes: listed
            .iter()
            .map(|id| htv_core::guide::Programme {
                channel: (*id).into(),
                start: now - 600,
                stop: now + 3600,
                title: format!("On {id}"),
                description: Some("ñ".repeat(300)),
            })
            .collect(),
        matches: Vec::new(),
        channels: channels
            .iter()
            .map(|id| htv_core::guide::Announced {
                id: (*id).into(),
                name: id.to_uppercase(),
                search: format!("{id} canal"),
            })
            .collect(),
    }
}

/// Title on air and whether the match was corrected, from the grid.
fn shown(db: &Store, channel: &str) -> Result<(Option<String>, bool)> {
    let rows = db.timetable(0, vec![channel.into()], 0, i64::MAX)?;
    assert_eq!(rows.len(), 1);
    let title = rows[0].items.first().map(|p| p.title.clone());
    // Every view of the guide agrees.
    assert_eq!(
        db.schedule(0, channel)?.first().map(|p| p.title.clone()),
        title
    );
    let air = db.on_air(0, &[channel.into()])?;
    assert_eq!(air.first().map(|a| a.items[0].title.clone()), title);
    Ok((title, rows[0].guide.as_ref().is_some_and(|g| g.manual)))
}

#[test]
fn corrected_guides_survive_refreshes_and_disabled_sources() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    let mut one = named("live", "1", "ES: LA 1 HD", "TDT");
    one.guide = Some("wrong".into());
    let items = [one, named("live", "2", "ES: NOVA", "TDT")];
    let a = db.save(None, "First", &source(), &items)?.id;
    let b = db
        .save(
            None,
            "Second",
            &source(),
            &[named("live", "9", "ES: LA 1 4K", "TDT")],
        )?
        .id;
    db.save_guide(a, &listing_of(&["wrong", "right"], &["wrong"]))?;
    db.save_guide(b, &listing_of(&["second"], &["second"]))?;
    let page = browse(db, 0, "live", "", "", 0, 10)?;
    assert_eq!(page.total, 2);
    let (la1, nova) = (page.items[0].id.as_str(), page.items[1].id.as_str());
    let title = |id: &str| Some(format!("On {id}"));
    assert_eq!(shown(db, la1)?, (title("wrong"), false));
    assert_eq!(shown(db, nova)?, (None, false));
    let rows = db.timetable(0, vec![la1.into()], 0, i64::MAX)?;
    assert_eq!(
        rows[0].items[0]
            .description
            .as_ref()
            .map(|d| d.chars().count()),
        Some(241)
    );

    // Candidates come from every active source, including channels without programmes.
    let found = db.guide_channels("CANAL")?;
    assert_eq!(found.len(), 3);
    let right = db.guide_channels("right canal")?;
    assert_eq!((right.len(), right[0].current.as_deref()), (1, None));
    let target = |account, channel: &str| Target {
        account,
        channel: channel.into(),
    };
    assert!(db.link_guide(0, la1, Some(&target(a, "missing"))).is_err());
    assert!(
        db.link_guide(0, "missing", Some(&target(a, "right")))
            .is_err()
    );

    // The corrected channel has no programmes yet. The wrong ones disappear at once and the
    // next import asks for the new channel.
    assert!(!db.link_guide(0, la1, Some(&target(a, "right")))?);
    assert_eq!(shown(db, la1)?, (None, true));
    assert!(db.corrected(0, la1)? && !db.corrected(0, nova)?);
    let (_, _, wanted) = db.guide_request(a)?;
    assert!(
        wanted
            .iter()
            .any(|c| c.linked && c.guide.as_deref() == Some("right"))
    );
    db.save_guide(a, &listing_of(&["wrong", "right"], &["wrong", "right"]))?;
    assert_eq!(shown(db, la1)?, (title("right"), true));

    // Another source can provide the guide, and the same channel can serve two.
    assert!(db.link_guide(0, nova, Some(&target(b, "second")))?);
    assert_eq!(shown(db, nova)?, (title("second"), true));

    // Catalog and guide refreshes, also when the file no longer mentions the channel.
    db.save(Some(a), "First", &source(), &items)?;
    db.save_guide(a, &listing_of(&["wrong", "right"], &["wrong", "right"]))?;
    assert_eq!(shown(db, la1)?, (title("right"), true));
    db.save_guide(a, &listing_of(&["wrong"], &["wrong"]))?;
    assert_eq!(shown(db, la1)?, (None, true));
    db.save_guide(a, &listing_of(&["wrong", "right"], &["wrong", "right"]))?;

    // A disabled source shows nothing instead of the match that was wrong.
    db.activate(b, false)?;
    assert_eq!(shown(db, nova)?, (None, true));
    assert!(db.guide_channels("second")?.is_empty());
    let db = &Store::open(&db.file)?;
    db.activate(b, true)?;
    assert_eq!(shown(db, nova)?, (title("second"), true));
    db.activate(a, false)?;
    assert_eq!(shown(db, la1)?, (None, true));
    db.activate(a, true)?;
    assert_eq!(shown(db, la1)?, (title("right"), true));

    // Undo, and removal of the source that provided a correction.
    assert!(db.link_guide(0, la1, None)?);
    assert_eq!(shown(db, la1)?, (title("wrong"), false));
    db.remove(b)?;
    assert_eq!(shown(db, nova)?, (None, false));
    Ok(())
}

#[test]
fn guides_that_match_nothing_still_offer_their_channels() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    let id = db.save(None, "Home", &source(), &[item("live", "1")])?.id;
    db.save_guide(id, &listing_of(&["old"], &["old"]))?;
    let guided = db.accounts()?[0].guided;
    assert_eq!(db.save_guide(id, &listing_of(&["new"], &[]))?, 0);
    assert_eq!(db.guide_channels("")?[0].channel, "new");
    assert_eq!(db.accounts()?[0].guided, guided);
    let kept: u32 = db
        .connect()?
        .query_row("SELECT COUNT(*) FROM programmes", [], |r| r.get(0))
        .map_err(database)?;
    assert_eq!(kept, 1);
    Ok(())
}

#[test]
fn upgrade_to_corrections_keeps_the_guide_and_activity() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    let mut channel = item("live", "1");
    channel.guide = Some("one".into());
    let id = db.save(None, "Home", &source(), &[channel])?.id;
    db.save_guide(id, &listing_of(&["one"], &["one"]))?;
    let key = browse(db, 0, "live", "", "", 0, 1)?.items[0].id.clone();
    db.favorite(0, "live", &key, true)?;
    db.connect()?
        .execute_batch("DROP TABLE guide_links; DROP TABLE guide_channels; PRAGMA user_version=6;")
        .map_err(database)?;
    let upgraded = Store::open(&db.file)?;
    assert_eq!(shown(&upgraded, &key)?, (Some("On one".into()), false));
    assert!(upgraded.title(0, "live", &key)?.favorite);
    // The guide is due, so its channels are known after the next start.
    assert_eq!(upgraded.accounts()?[0].guided, 0);
    assert!(upgraded.guide_channels("")?.is_empty());
    upgraded.save_guide(id, &listing_of(&["one"], &["one"]))?;
    assert!(upgraded.link_guide(
        0,
        &key,
        Some(&Target {
            account: id,
            channel: "one".into()
        })
    )?);
    Store::open(&db.file)?;
    assert_eq!(shown(&upgraded, &key)?, (Some("On one".into()), true));
    Ok(())
}

#[test]
fn profiles_isolate_activity_and_guest_discards_it() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    let id = db.save(None, "Home", &source(), &[item("movie", "1")])?.id;
    db.favorite(id, "movie", "1", true)?;
    let other = db.for_profile(1)?;
    other.progress(id, "movie", "1", 14., 60.)?;
    let guest = db.for_profile(-1)?;
    guest.progress(id, "movie", "1", 27., 60.)?;
    assert_eq!(guest.title(id, "movie", "1")?.position, 27.);
    assert_eq!(db.for_profile(-1)?.title(id, "movie", "1")?.position, 0.);
    assert!(db.title(id, "movie", "1")?.favorite);
    assert!(!other.title(id, "movie", "1")?.favorite);
    assert_eq!(db.title(id, "movie", "1")?.position, 0.);
    assert_eq!(db.for_profile(1)?.title(id, "movie", "1")?.position, 14.);
    Ok(())
}

#[test]
fn collections_keep_unavailable_parts_in_order() -> Result<()> {
    let temp = temporary()?;
    let db = &temp.0;
    let film = |part: &str| {
        let mut f = item("movie", part);
        f.metadata.insert("collection".into(), "Demo".into());
        f.metadata.insert("part".into(), part.into());
        f
    };
    let first = db
        .save(None, "First", &source(), &[film("2"), film("1")])?
        .id;
    let second = db.save(None, "Second", &source(), &[film("1")])?.id;
    db.activate(second, true)?;
    db.activate(first, false)?;
    let rows = db.collections(false)?;
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0]["part"], 1);
    assert_eq!(rows[0]["available"], true);
    assert_eq!(rows[1]["available"], false);
    let ids = serde_json::json!([{"id":rows[0]["id"],"kind":"movie"}]);
    assert_eq!(db.list_titles(&ids.to_string(), false)?.len(), 1);
    Ok(())
}
