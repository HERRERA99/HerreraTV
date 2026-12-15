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
    let mut fields = super::metadata::fields(v);
    fields.retain(|key, _| matches!(key.as_str(), "collection" | "part"));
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

/// Transport details never cross the desktop IPC boundary.
#[derive(Clone, PartialEq, Eq)]
pub enum Location {
    /// Direct HTTP(S) link, including links resolved by a configured Debrid add-on.
    Direct(String),
    /// BitTorrent v1 magnet with an optional file index.
    Torrent(String, Option<usize>),
}

/// A display label plus the private playback location.
#[derive(Clone)]
pub struct Stream {
    /// Provider description, including quality, language and size when supplied.
    pub label: String,
    /// Resolved address or magnet.
    pub location: Location,
    /// Peers sharing the whole torrent, as reported by the add-on.
    pub seeds: Option<u32>,
    /// The add-on itself serves the link and may start work when it is opened, such as
    /// adding a torrent to a Debrid account.
    pub on_demand: bool,
}

/// Add-ons only report seeds inside their descriptions, such as `👤 45`.
fn seeds(label: &str) -> Option<u32> {
    let lower = label.to_lowercase();
    ["👤", "👥", "🌱", "seeders:", "seeds:"]
        .iter()
        .find_map(|mark| {
            let rest = lower.split_once(mark)?.1;
            let rest = rest.trim_start_matches(|c: char| c.is_whitespace() || c == '\u{fe0f}');
            let end = rest.find(|c: char| !c.is_ascii_digit());
            rest[..end.unwrap_or(rest.len())].parse().ok()
        })
}

fn parse_stream(s: &Value) -> Option<Stream> {
    let location = if let Some(url) = s["url"].as_str().and_then(|v| http_url(v, None)) {
        if !s["behaviorHints"]["proxyHeaders"].is_null() {
            return None;
        }
        Location::Direct(url.into())
    } else {
        let hash = s["infoHash"].as_str()?;
        if hash.len() != 40 || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        let file = if s["fileIdx"].is_null() {
            None
        } else {
            Some(usize::try_from(s["fileIdx"].as_u64()?).ok()?)
        };
        let mut magnet = Url::parse(&format!("magnet:?xt=urn:btih:{hash}")).ok()?;
        for entry in array(&s["sources"]).iter().filter_map(text).take(32) {
            if let Some(tracker) = entry.strip_prefix("tracker:")
                && let Ok(url) = Url::parse(tracker)
                && matches!(url.scheme(), "http" | "https" | "udp")
                && url.host().is_some()
            {
                magnet.query_pairs_mut().append_pair("tr", tracker);
            }
        }
        Location::Torrent(magnet.into(), file)
    };
    let mut parts = Vec::new();
    for field in [
        &s["name"],
        &s["title"],
        &s["description"],
        &s["behaviorHints"]["filename"],
    ] {
        if let Some(label) = field.as_str() {
            for line in label
                .lines()
                .map(str::trim)
                .filter(|v| !v.is_empty() && !v.contains("://") && !v.contains("magnet:"))
                .take(5)
            {
                if !parts.contains(&line) {
                    parts.push(line);
                }
            }
        }
    }
    let mut label = parts.join(" · ").chars().take(500).collect::<String>();
    if let Some(size) = s["behaviorHints"]["videoSize"].as_u64() {
        label.push_str(&format!(" · {:.2} GB", size as f64 / 1e9));
    }
    Some(Stream {
        seeds: matches!(location, Location::Torrent(..))
            .then(|| seeds(&label))
            .flatten(),
        label,
        location,
        on_demand: false,
    })
}

/// Fetch all selectable results. Distinguish an empty response from unsupported transports.
pub fn streams(raw: &str, kind: &str, id: &str) -> Result<Vec<Stream>> {
    let response = resource(raw, "stream", kind, id)?;
    let rows = response["streams"].as_array().ok_or(INVALID)?;
    let mut entries = rows.iter().filter_map(parse_stream).collect::<Vec<_>>();
    let home = endpoint(raw)?;
    for entry in &mut entries {
        if let Location::Direct(url) = &entry.location {
            entry.on_demand = Url::parse(url).is_ok_and(|u| u.host() == home.host());
        }
    }
    if entries.is_empty() && !rows.is_empty() {
        return Err("unsupported_stream");
    }
    Ok(entries)
}

/// Direct-only probe for file track inspection.
pub fn stream(raw: &str, kind: &str, id: &str) -> Result<String> {
    streams(raw, kind, id)?
        .into_iter()
        .find_map(|s| match s.location {
            Location::Direct(url) => Some(url),
            _ => None,
        })
        .ok_or("unsupported_stream")
}

/// Candidate returned by an explicit Cinemeta search.
#[derive(Serialize)]
pub struct Match {
    /// IMDb title identifier.
    pub id: String,
    /// Name to confirm before choosing the match.
    pub name: String,
    /// Release year or series range.
    pub year: String,
}

/// Look up a movie or series by name, leaving disambiguation to the viewer.
pub fn search(kind: &str, name: &str) -> Result<Vec<Match>> {
    if !matches!(kind, "series" | "movie") || name.trim().is_empty() || name.len() > 512 {
        return Err(INVALID);
    }
    let mut url = endpoint("https://v3-cinemeta.strem.io/manifest.json")?;
    url.path_segments_mut()
        .map_err(|_| INVALID)?
        .pop()
        .push("catalog")
        .push(kind)
        .push("top")
        .push(&format!("search={}.json", name.trim()));
    let response = json(&url)?;
    Ok(array(&response["metas"])
        .iter()
        .filter_map(|row| {
            Some(Match {
                id: text(&row["id"])?.into(),
                name: text(&row["name"])?.into(),
                year: text(&row["releaseInfo"]).unwrap_or_default().into(),
            })
        })
        .take(20)
        .collect())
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
#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    #[test]
    fn torrent_file_and_trackers() {
        let value = serde_json::json!({"infoHash":"0123456789abcdef0123456789abcdef01234567","fileIdx":2,
            "sources":["tracker:udp://example.invalid:80","dht:node"],"title":"1080p H265\nhttps://private.invalid/key"});
        let stream = parse_stream(&value).unwrap();
        assert_eq!(stream.label, "1080p H265");
        assert!(matches!(stream.location,Location::Torrent(m,Some(2)) if m.contains("tr=udp")));
        assert!(parse_stream(&serde_json::json!({"infoHash":"bad"})).is_none());
        assert_eq!(stream.seeds, None);
    }
    #[test]
    fn seeds_come_from_the_description() {
        assert_eq!(seeds("1080p · 👤 45 💾 2.1 GB"), Some(45));
        assert_eq!(seeds("👤 0"), Some(0));
        assert_eq!(seeds("HD · Seeders: 7"), Some(7));
        assert_eq!(seeds("👤 unknown"), None);
        assert_eq!(seeds("1080p"), None);
    }
}
