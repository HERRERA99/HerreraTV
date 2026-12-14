// SPDX-License-Identifier: GPL-3.0-or-later
//! Stremio HTTP transport. Keep configured endpoints and stream URLs in Rust.
use super::{BTreeMap, HashSet, Item, Result, Url, Value, http_url, open};
use serde::Serialize;
use std::time::Duration;

const INVALID: &str = "invalid_addon";

/// Public capabilities shown before installation.
#[derive(Serialize)]
pub struct Manifest {
    name: String,
    /// Supported resources advertised by the add-on.
    pub resources: Vec<String>,
    #[serde(skip)]
    catalogs: Vec<(String, String, String)>,
}

fn endpoint(raw: &str) -> Result<Url> {
    let address = raw.trim().replacen("stremio://", "https://", 1);
    let url = http_url(&address, None).ok_or(INVALID)?;
    if !url.path().ends_with("/manifest.json") {
        return Err(INVALID);
    }
    Ok(url)
}

fn json(url: &Url) -> Result<Value> {
    let agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(12)))
        .https_only(url.scheme() == "https")
        .max_redirects(4)
        .build()
        .into();
    serde_json::from_reader(open(&agent, url, 8 * 1024 * 1024)?).map_err(|_| INVALID)
}

fn resource(raw: &str, resource: &str, kind: &str, id: &str) -> Result<Value> {
    let mut url = endpoint(raw)?;
    url.path_segments_mut()
        .map_err(|_| INVALID)?
        .pop()
        .push(resource)
        .push(kind)
        .push(&format!("{id}.json"));
    json(&url)
}

fn array(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

fn text(value: &Value) -> Option<&str> {
    value
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 1024 && !s.chars().any(char::is_control))
}

/// Fetch the public description without visiting catalog or playback endpoints.
pub fn inspect(raw: &str) -> Result<Manifest> {
    let data = json(&endpoint(raw)?)?;
    text(&data["id"]).ok_or(INVALID)?;
    let name = text(&data["name"]).ok_or(INVALID)?.to_owned();
    let resources = array(&data["resources"])
        .iter()
        .filter_map(|v| text(v).or_else(|| text(&v["name"])))
        .filter(|s| matches!(*s, "catalog" | "meta" | "stream" | "subtitles"))
        .map(str::to_owned)
        .collect::<Vec<_>>();
    let catalogs = array(&data["catalogs"])
        .iter()
        .filter_map(|v| {
            let kind = text(&v["type"])?;
            if !matches!(kind, "movie" | "series")
                || array(&v["extra"]).iter().any(|e| e["isRequired"] == true)
                || !array(&v["extraRequired"]).is_empty()
            {
                return None;
            }
            let id = text(&v["id"])?;
            Some((
                kind.to_owned(),
                id.to_owned(),
                text(&v["name"]).unwrap_or(&name).to_owned(),
            ))
        })
        .take(24)
        .collect::<Vec<_>>();
    if catalogs.is_empty()
        && !resources
            .iter()
            .any(|s| matches!(s.as_str(), "stream" | "subtitles" | "meta"))
    {
        return Err(INVALID);
    }
    Ok(Manifest {
        name,
        resources,
        catalogs,
    })
}

fn metadata(v: &Value) -> BTreeMap<String, String> {
    let mut fields = BTreeMap::new();
    for (field, key) in [
        ("releaseInfo", "year"),
        ("imdbRating", "rating"),
        ("description", "plot"),
        ("poster", "poster"),
        ("background", "backdrop"),
        ("released", "released"),
    ] {
        if let Some(value) = v[field].as_str().filter(|s| s.len() <= 8192) {
            fields.insert(key.into(), value.into());
        }
    }
    for key in ["genres", "cast", "director"] {
        let list = array(&v[key])
            .iter()
            .filter_map(text)
            .take(30)
            .collect::<Vec<_>>();
        if !list.is_empty() {
            fields.insert(key.trim_end_matches('s').into(), list.join(", "));
        }
    }
    if let Some(id) = text(&v["imdb_id"])
        .or_else(|| text(&v["id"]))
        .filter(|id| id.starts_with("tt") && id[2..].bytes().all(|c| c.is_ascii_digit()))
    {
        fields.insert("imdb".into(), id.to_owned());
    }
    fields
}

fn item(v: &Value, kind: &str, category: &str) -> Option<Item> {
    let id = text(&v["id"])?;
    if id.contains(['/', '?', '#']) || id.contains("://") {
        return None;
    }
    let mut fields = metadata(v);
    let title = text(&v["name"]).or_else(|| text(&v["title"]))?;
    let number = |key: &str| v[key].as_u64().and_then(|n| u32::try_from(n).ok());
    Some(Item {
        id: id.into(),
        kind: kind.into(),
        title: title.into(),
        category: category.into(),
        season: number("season"),
        episode: number("episode").or_else(|| number("number")),
        logo: fields.remove("poster"),
        description: fields.remove("plot"),
        metadata: fields,
        guide: None,
        url: String::new(),
    })
}

/// Import the default page of each compatible catalog.
pub fn catalog(raw: &str, manifest: &Manifest) -> Result<Vec<Item>> {
    let mut seen = HashSet::new();
    let mut items = Vec::new();
    for (kind, id, name) in &manifest.catalogs {
        let response = resource(raw, "catalog", kind, id)?;
        for v in response["metas"].as_array().ok_or(INVALID)? {
            if let Some(entry) = item(v, kind, name)
                && seen.insert((kind, entry.id.clone()))
            {
                items.push(entry);
            }
        }
    }
    if !manifest.catalogs.is_empty() && items.is_empty() {
        return Err("empty");
    }
    Ok(items)
}

/// Fetch a title and its numbered videos.
pub fn details(raw: &str, kind: &str, id: &str) -> Result<(BTreeMap<String, String>, Vec<Item>)> {
    let response = resource(raw, "meta", kind, id)?;
    let meta = &response["meta"];
    if !meta.is_object() {
        return Err(INVALID);
    }
    let mut seen = HashSet::new();
    let videos = array(&meta["videos"])
        .iter()
        .filter_map(|v| item(v, "episode", ""))
        .filter(|e| seen.insert(e.id.clone()))
        .collect();
    Ok((metadata(meta), videos))
}

/// Resolve the first playable direct stream, excluding external players and custom headers.
pub fn stream(raw: &str, kind: &str, id: &str) -> Result<String> {
    let response = resource(raw, "stream", kind, id)?;
    array(&response["streams"])
        .iter()
        .filter(|s| s["behaviorHints"]["proxyHeaders"].is_null())
        .find_map(|s| http_url(s["url"].as_str()?, None))
        .map(String::from)
        .ok_or("unsupported_stream")
}

/// Direct subtitle tracks with language tags for the native player.
pub fn subtitles(raw: &str, kind: &str, id: &str) -> Result<Vec<(String, String)>> {
    let response = resource(raw, "subtitles", kind, id)?;
    Ok(array(&response["subtitles"])
        .iter()
        .filter_map(|v| {
            let lang = text(&v["lang"])?;
            let url = http_url(v["url"].as_str()?, None)?;
            Some((lang.to_owned(), url.into()))
        })
        .take(12)
        .collect())
}
