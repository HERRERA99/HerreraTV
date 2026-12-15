//! Provider credentials, playlist import and Xtream Codes catalogs.
mod metadata;
pub mod reach;
pub mod stremio;
use crate::naming;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    fmt::Write,
    fs::File,
    io::Read,
    path::Path,
    time::Duration,
};
use ureq::{Agent, ResponseExt};
use url::Url;

const MAX_BYTES: u64 = 96 * 1024 * 1024;
const INVALID: &str = "invalid_catalog";
type Result<T> = std::result::Result<T, &'static str>;

/// Private source descriptor. Never return it to the UI or log it.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    /// One of xtream, url or file.
    pub kind: String,
    /// Base URL, playlist URL or absolute path selected in a native picker.
    pub url: String,
    /// Xtream username.
    #[serde(default)]
    pub username: String,
    /// Xtream password.
    #[serde(default)]
    pub password: String,
}

/// Catalog entry for the private snapshot. Exclude the playback URL from UI data.
#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    /// Normalized title and technical information, without playback URLs.
    #[serde(default)]
    pub metadata: BTreeMap<String, String>,
    /// Stable identifier within a source and kind.
    pub id: String,
    /// One of live, movie, series or episode.
    pub kind: String,
    /// Display title.
    pub title: String,
    /// Provider group.
    pub category: String,
    /// Optional public artwork.
    pub logo: Option<String>,
    /// One-based season number, or zero for specials.
    pub season: Option<u32>,
    /// Provider episode number.
    pub episode: Option<u32>,
    /// Optional synopsis.
    pub description: Option<String>,
    /// Programme guide identifier of a channel.
    #[serde(default)]
    pub guide: Option<String>,
    /// Sensitive playback URL. Empty for series until an episode is chosen.
    pub url: String,
}

/// Imported snapshot.
pub struct Catalog {
    /// Playable entries in provider order.
    pub items: Vec<Item>,
    /// Sensitive guide address announced by a playlist.
    pub guide: Option<String>,
}

/// Public account details from an Xtream sign-in.
#[derive(Clone, Debug, Default, Serialize)]
pub struct Subscription {
    /// Provider status, such as `Active`.
    pub status: Option<String>,
    /// End of the subscription in Unix seconds.
    pub expires: Option<i64>,
    /// Streams allowed at the same time.
    pub connections: Option<u32>,
    /// Streams in use now.
    pub active: Option<u32>,
    /// Trial account.
    pub trial: bool,
}

/// Validate credentials and import a snapshot. Call on a worker thread.
pub fn load(source: &Source) -> Result<Catalog> {
    let catalog = match source.kind.as_str() {
        "xtream" => Catalog {
            items: Xtream::new(source)?.catalog()?,
            guide: None,
        },
        "url" => {
            let url = http_url(source.url.trim(), None).ok_or("invalid_source")?;
            let (base, bytes) = fetch(&client(&url), &url, MAX_BYTES)?;
            playlist(bytes, Some(&base))?
        }
        "file" => {
            let path = Path::new(&source.url);
            if !path.is_absolute()
                || !path
                    .extension()
                    .and_then(|v| v.to_str())
                    .is_some_and(|ext| {
                        ext.eq_ignore_ascii_case("m3u") || ext.eq_ignore_ascii_case("m3u8")
                    })
            {
                return Err("invalid_source");
            }
            if !path.is_file() {
                return Err("file");
            }
            let mut bytes = Vec::new();
            File::open(path)
                .and_then(|f| f.take(MAX_BYTES + 1).read_to_end(&mut bytes))
                .map_err(|_| "file")?;
            if bytes.len() as u64 > MAX_BYTES {
                return Err("too_large");
            }
            playlist(bytes, None)?
        }
        _ => return Err("invalid_source"),
    };
    if catalog.items.is_empty() {
        Err("empty")
    } else {
        Ok(catalog)
    }
}

/// Read the subscription limits. Only Xtream accounts report them.
pub fn subscription(source: &Source) -> Result<Subscription> {
    let login: Value = Xtream::new(source)?.request("", None)?;
    let info = &login["user_info"];
    if !info.is_object() {
        return Err(INVALID);
    }
    let number = |key: &str| number_id(&info[key]);
    Ok(Subscription {
        status: scalar(&info["status"]).filter(|s| s.len() <= 40),
        expires: number("exp_date").and_then(|s| s.parse().ok()),
        connections: number("max_connections").and_then(|s| s.parse().ok()),
        active: number("active_cons").and_then(|s| s.parse().ok()),
        trial: scalar(&info["is_trial"]).as_deref() == Some("1"),
    })
}

pub(crate) fn client(url: &Url) -> Agent {
    Agent::config_builder()
        .user_agent(concat!("HerreraTV/", env!("CARGO_PKG_VERSION")))
        .max_redirects(5)
        .https_only(url.scheme() == "https")
        .timeout_connect(Some(Duration::from_secs(8)))
        .timeout_global(Some(Duration::from_secs(240)))
        .timeout_per_read(Some(Duration::from_secs(40)))
        .build()
        .into()
}

pub(crate) fn http_url(raw: &str, base: Option<&Url>) -> Option<Url> {
    if raw.is_empty() || raw.chars().any(char::is_control) {
        return None;
    }
    let mut url = Url::options().base_url(base).parse(raw).ok()?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return None;
    }
    url.set_fragment(None);
    Some(url)
}

// Raw transport errors routinely include the provider URL and its credentials.
fn redact(err: ureq::Error) -> &'static str {
    match err {
        ureq::Error::Timeout(_) => "timeout",
        ureq::Error::StatusCode(401 | 403) => "unauthorized",
        ureq::Error::BodyExceedsLimit(_) => "too_large",
        _ => "network",
    }
}

/// Stream a large response instead of holding it in memory.
pub(crate) fn open(agent: &Agent, url: &Url, limit: u64) -> Result<impl Read + use<>> {
    let response = agent.get(url.as_str()).call().map_err(redact)?;
    Ok(response
        .into_body()
        .into_with_config()
        .limit(limit)
        .reader())
}

fn fetch(agent: &Agent, url: &Url, limit: u64) -> Result<(Url, Vec<u8>)> {
    let mut response = agent.get(url.as_str()).call().map_err(redact)?;
    let base = http_url(&response.get_uri().to_string(), None).ok_or(INVALID)?;
    let bytes = response
        .body_mut()
        .with_config()
        .limit(limit)
        .read_to_vec()
        .map_err(redact)?;
    Ok((base, bytes))
}

fn label(raw: &str) -> Option<&str> {
    let value = raw.trim();
    (!value.is_empty()
        && !value.contains("://")
        && !value.contains("password=")
        && !value.contains("username=")
        && !value.contains("token="))
    .then_some(value)
}

fn artwork(raw: &str, base: Option<&Url>) -> Option<String> {
    let url = http_url(raw.trim(), base)?;
    // Query strings frequently contain short-lived access credentials.
    url.query().is_none().then(|| url.into())
}

fn scalar(value: &Value) -> Option<String> {
    match value {
        Value::String(s) => label(s).map(str::to_owned),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn number_id(value: &Value) -> Option<String> {
    scalar(value).filter(|s| s.bytes().all(|c| c.is_ascii_digit()))
}

pub(crate) struct Xtream<'a> {
    source: &'a Source,
    base: Url,
    agent: Agent,
}

impl<'a> Xtream<'a> {
    pub(crate) fn new(source: &'a Source) -> Result<Self> {
        if source.kind != "xtream"
            || [&source.username, &source.password]
                .iter()
                .any(|value| matches!(value.trim(), "" | "." | ".."))
        {
            return Err("invalid_source");
        }
        let mut base = http_url(source.url.trim(), None).ok_or("invalid_source")?;
        base.set_query(None);
        let has_script = base.path().trim_end_matches('/').ends_with(".php");
        {
            let mut path = base.path_segments_mut().map_err(|_| "invalid_source")?;
            path.pop_if_empty();
            if has_script {
                path.pop();
            }
            path.push("");
        }
        Ok(Self {
            source,
            agent: client(&base),
            base,
        })
    }

    pub(crate) fn guide(&self) -> Result<Url> {
        let mut url = self.base.join("xmltv.php").map_err(|_| "invalid_source")?;
        url.query_pairs_mut()
            .append_pair("username", &self.source.username)
            .append_pair("password", &self.source.password);
        Ok(url)
    }

    pub(crate) fn request<T: serde::de::DeserializeOwned>(
        &self,
        action: &str,
        media: Option<&str>,
    ) -> Result<T> {
        let mut url = self
            .base
            .join("player_api.php")
            .map_err(|_| "invalid_source")?;
        {
            let mut params = url.query_pairs_mut();
            params
                .append_pair("username", &self.source.username)
                .append_pair("password", &self.source.password);
            if !action.is_empty() {
                params.append_pair("action", action);
            }
            if let Some(id) = media {
                params.append_pair(
                    match action {
                        "get_vod_info" => "vod_id",
                        "get_short_epg" => "stream_id",
                        _ => "series_id",
                    },
                    id,
                );
            }
        }
        let limit = match action {
            "" | "get_short_epg" => 256 * 1024,
            "get_vod_info" => 4 * 1024 * 1024,
            "get_series_info" => 16 * 1024 * 1024,
            _ if action.ends_with("_categories") => 4 * 1024 * 1024,
            _ => MAX_BYTES,
        };
        let (_, body) = fetch(&self.agent, &url, limit)?;
        serde_json::from_slice(body.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&body))
            .map_err(|_| INVALID)
    }

    fn playback(&self, kind: &str, id: &str, ext: &str) -> Result<String> {
        let mut url = self.base.clone();
        url.path_segments_mut()
            .map_err(|_| "invalid_source")?
            .pop_if_empty()
            .extend([
                kind,
                &self.source.username,
                &self.source.password,
                &format!("{id}.{ext}"),
            ]);
        Ok(url.into())
    }

    fn catalog(&self) -> Result<Vec<Item>> {
        let login: Value = self.request("", None)?;
        let info = &login["user_info"];
        match &info["auth"] {
            Value::Bool(true) => (),
            Value::Null => return Err(INVALID),
            auth if scalar(auth).as_deref() == Some("1") => (),
            _ => return Err("unauthorized"),
        }
        if info["status"]
            .as_str()
            .is_some_and(|status| !status.trim().eq_ignore_ascii_case("active"))
        {
            return Err("unauthorized");
        }
        let formats = info["allowed_output_formats"].as_array();
        let live_ext = if formats
            .is_some_and(|f| f.iter().any(|e| e == "m3u8") && !f.iter().any(|e| e == "ts"))
        {
            "m3u8"
        } else {
            "ts"
        };
        let mut catalog = Vec::new();
        for (kind, action, groups) in [
            ("live", "get_live_streams", "get_live_categories"),
            ("movie", "get_vod_streams", "get_vod_categories"),
            ("series", "get_series", "get_series_categories"),
        ] {
            // Fetch each list independently, dropping its raw JSON before reading the next.
            // Fail the whole snapshot on a broken media endpoint. Group names are optional.
            let rows = match self.request(action, None)? {
                Rows::List(rows) => rows,
                Rows::Map(rows) => rows.into_values().collect(),
                // Panels answer null, false or {} when a subscription lacks a section.
                Rows::Missing(_) => Vec::new(),
            };
            let rows: Vec<Listing> = rows.into_iter().filter_map(|row| row.0).collect();
            if rows.is_empty() {
                continue;
            }
            let categories = self
                .request::<Vec<Value>>(groups, None)
                .unwrap_or_default()
                .iter()
                .filter_map(|row| {
                    Some((scalar(&row["category_id"])?, scalar(&row["category_name"])?))
                })
                .collect::<HashMap<_, _>>();
            let mut seen = HashSet::new();
            for row in rows {
                let id = if kind == "series" {
                    row.series_id
                } else {
                    row.stream_id
                }
                .filter(|id| seen.insert(id.clone()));
                let Some(id) = id else { continue };
                if kind == "live" && row.title.as_deref().is_some_and(naming::separator) {
                    continue;
                }
                let ext = if kind == "live" {
                    live_ext
                } else {
                    extension(&row.ext)
                };
                catalog.push(Item {
                    metadata: if kind == "live" {
                        BTreeMap::new()
                    } else {
                        let mut fields = row.metadata;
                        if let Some(url) = row.backdrop.as_deref().and_then(|s| self.logo(s)) {
                            fields.insert("backdrop".into(), url);
                        }
                        fields
                    },
                    title: row.title.unwrap_or_else(|| format!("#{id}")),
                    category: categories
                        .get(&row.category)
                        .cloned()
                        .unwrap_or_else(|| "Otros".to_owned()),
                    logo: self.logo(&row.logo),
                    description: row.plot,
                    guide: row.guide.filter(|_| kind == "live"),
                    url: if kind == "series" {
                        String::new()
                    } else {
                        self.playback(kind, &id, ext)?
                    },
                    id,
                    kind: kind.to_owned(),
                    season: None,
                    episode: None,
                });
            }
        }
        Ok(catalog)
    }

    fn logo(&self, raw: &str) -> Option<String> {
        let url = artwork(raw, Some(&self.base))?;
        (!url.contains(&self.source.password) && !url.contains(&self.source.username))
            .then_some(url)
    }
}

// Deserialize each heterogeneous provider object separately. Ignored strings,
// artwork lists and other provider extras need not live for the entire snapshot.
#[derive(Deserialize)]
#[serde(untagged)]
enum Rows {
    List(Vec<Row>),
    Map(BTreeMap<String, Row>),
    /// The type only restricts which JSON values are accepted.
    Missing(#[expect(dead_code)] Option<bool>),
}

/// None for separators and malformed rows, which must not reject the rest of the list.
#[derive(Deserialize)]
#[serde(from = "Value")]
struct Row(Option<Listing>);

impl From<Value> for Row {
    fn from(row: Value) -> Self {
        Self(Listing::new(&row))
    }
}

struct Listing {
    metadata: BTreeMap<String, String>,
    guide: Option<String>,
    stream_id: Option<String>,
    series_id: Option<String>,
    title: Option<String>,
    category: String,
    logo: String,
    backdrop: Option<String>,
    plot: Option<String>,
    ext: String,
}

impl Listing {
    fn new(row: &Value) -> Option<Self> {
        let stream_id = number_id(&row["stream_id"]);
        let series_id = number_id(&row["series_id"]);
        if stream_id.is_none() && series_id.is_none() {
            return None;
        }
        Some(Self {
            metadata: if row.get("epg_channel_id").is_some() || row["stream_type"] == "live" {
                BTreeMap::new()
            } else {
                metadata::fields(row)
            },
            guide: scalar(&row["epg_channel_id"]).filter(|s| s != "null"),
            stream_id,
            series_id,
            title: scalar(&row["name"]).or_else(|| scalar(&row["title"])),
            category: scalar(&row["category_id"]).unwrap_or_default(),
            backdrop: row["backdrop_path"]
                .as_str()
                .or_else(|| {
                    row["backdrop_path"]
                        .as_array()?
                        .iter()
                        .find_map(Value::as_str)
                })
                .filter(|s| !matches!(s.trim(), "" | "null" | "N/A"))
                .map(str::to_owned),
            logo: row["stream_icon"]
                .as_str()
                .filter(|s| !s.is_empty())
                .or_else(|| row["cover"].as_str())
                .unwrap_or_default()
                .into(),
            plot: scalar(&row["plot"]).or_else(|| scalar(&row["description"])),
            ext: scalar(&row["container_extension"]).unwrap_or_default(),
        })
    }
}

fn extension(ext: &str) -> &str {
    let ext = ext.trim_start_matches('.');
    if (1..=8).contains(&ext.len()) && ext.bytes().all(|v| v.is_ascii_alphanumeric()) {
        ext
    } else {
        "mp4"
    }
}

/// Load a single movie or series, including its episode index, on a worker thread.
pub fn details(
    source: &Source,
    kind: &str,
    id: &str,
) -> Result<(BTreeMap<String, String>, Vec<Item>)> {
    if id.is_empty() || !id.bytes().all(|c| c.is_ascii_digit()) {
        return Err("invalid_source");
    }
    let api = Xtream::new(source)?;
    let action = match kind {
        "series" => "get_series_info",
        "movie" => "get_vod_info",
        _ => return Err("invalid"),
    };
    let info: Value = api.request(action, Some(id))?;
    if !info.is_object() || info["user_info"]["auth"] == 0 {
        return Err(INVALID);
    }
    let mut fields = BTreeMap::new();
    for row in [
        &info,
        &info["movie_data"],
        &info["series_data"],
        &info["info"],
    ] {
        if !row.is_object() {
            continue;
        }
        fields.extend(metadata::fields(row));
        if let Some(plot) = ["plot", "description", "overview"]
            .iter()
            .find_map(|k| scalar(&row[*k]).filter(|s| s != "null"))
        {
            fields.insert("plot".into(), plot);
        }
        for (name, keys) in [
            ("poster", "movie_image cover_big cover stream_icon poster"),
            ("backdrop", "backdrop_path backdrop fanart"),
        ] {
            let picture = keys.split_whitespace().find_map(|key| {
                let raw = &row[key];
                let images = raw
                    .as_array()
                    .map_or_else(|| std::slice::from_ref(raw), Vec::as_slice);
                images
                    .iter()
                    .filter_map(Value::as_str)
                    .filter(|s| !matches!(s.trim(), "null" | "N/A" | ""))
                    .find_map(|s| api.logo(s))
            });
            if let Some(url) = picture {
                fields.insert(name.into(), url);
            }
        }
        let gallery = row["backdrop_path"]
            .as_array()
            .map(Vec::as_slice)
            .unwrap_or_default()
            .iter()
            .filter_map(Value::as_str)
            .filter_map(|s| api.logo(s))
            .take(12)
            .collect::<Vec<_>>();
        if gallery.len() > 1 {
            // Public artwork has no query and spaces are escaped.
            fields.insert("gallery".into(), gallery.join(" "));
        }
    }
    for row in info["seasons"].as_array().into_iter().flatten().take(200) {
        let Some(number) = number_id(&row["season_number"]) else {
            continue;
        };
        let cover = ["cover_big", "cover", "cover_tmdb"]
            .iter()
            .filter_map(|k| row[*k].as_str())
            .filter(|s| !matches!(s.trim(), "null" | "N/A" | ""))
            .find_map(|s| api.logo(s));
        for (name, value) in [
            ("name", scalar(&row["name"])),
            ("plot", scalar(&row["overview"])),
            ("released", scalar(&row["air_date"])),
            ("rating", scalar(&row["vote_average"]).filter(|s| s != "0")),
            ("cover", cover),
        ] {
            if let Some(value) = value.filter(|s| s != "null" && s.len() <= 8192) {
                fields.insert(format!("season.{number}.{name}"), value);
            }
        }
    }
    let items = if kind == "series" && !info["episodes"].is_null() {
        parse_episodes(&api, &info)?
    } else {
        Vec::new()
    };
    if items.is_empty() && fields.is_empty() {
        return Err("empty");
    }
    Ok((fields, items))
}

fn parse_episodes(api: &Xtream<'_>, info: &Value) -> Result<Vec<Item>> {
    let mut result = Vec::new();
    let mut seen = HashSet::new();
    let mut collect = |season: Option<u32>, rows: &Value| -> Result<()> {
        for row in rows.as_array().ok_or(INVALID)? {
            let Some(id) = number_id(&row["id"]).or_else(|| number_id(&row["stream_id"])) else {
                continue;
            };
            if !seen.insert(id.clone()) {
                continue;
            }
            let number = |v: &Value| number_id(v).and_then(|s| s.parse::<u32>().ok());
            let season = number(&row["season"]).or(season);
            let episode = number(&row["episode_num"]);
            let ext = extension(row["container_extension"].as_str().unwrap_or_default());
            let details = &row["info"];
            let mut metadata = metadata::fields(row);
            metadata.extend(metadata::fields(details));
            result.push(Item {
                metadata,
                title: scalar(&row["title"])
                    .or_else(|| scalar(&row["name"]))
                    .unwrap_or_else(|| format!("#{id}")),
                category: season.map_or_else(|| "Otros".into(), |s| format!("Temporada {s}")),
                description: scalar(&details["plot"])
                    .or_else(|| scalar(&details["description"]))
                    .or_else(|| scalar(&row["plot"])),
                logo: ["movie_image", "cover", "still_path"]
                    .iter()
                    .filter_map(|k| details[*k].as_str())
                    .find_map(|s| api.logo(s)),
                url: api.playback("series", &id, ext)?,
                kind: "episode".into(),
                season,
                episode,
                guide: None,
                id,
            });
        }
        Ok(())
    };
    match &info["episodes"] {
        Value::Object(map) => {
            for (key, rows) in map {
                collect(key.parse().ok(), rows)?
            }
        }
        Value::Array(rows) if rows.first().is_some_and(Value::is_array) => {
            for (i, rows) in rows.iter().enumerate() {
                collect(Some(i as u32), rows)?
            }
        }
        rows => collect(None, rows)?,
    }
    result.sort_by_key(|row| {
        (
            row.season.unwrap_or(u32::MAX),
            row.episode.unwrap_or(u32::MAX),
        )
    });
    Ok(result)
}

#[derive(Default)]
struct Tags<'a> {
    name: &'a str,
    category: &'a str,
    logo: &'a str,
    collection: &'a str,
    part: &'a str,
    guide_id: &'a str,
    movie: bool,
}

fn tags(mut text: &str) -> Tags<'_> {
    let mut result = Tags::default();
    // Scan attributes before the first unquoted comma. Commas in the remaining
    // title and spaces inside provider group labels must be preserved.
    while !text.is_empty() {
        text = text.trim_start();
        if let Some(title) = text.strip_prefix(',') {
            if let Some(name) = label(title) {
                result.name = name
            }
            break;
        }
        let end = text.find(['=', ',', ' ', '\t']).unwrap_or(text.len());
        let key = &text[..end];
        text = text[end..].trim_start();
        let Some(value) = text.strip_prefix('=') else {
            continue;
        };
        text = value.trim_start();
        let value = if let Some(quote @ ('"' | '\'')) = text.chars().next() {
            text = &text[1..];
            let Some((value, rest)) = text.split_once(quote) else {
                break;
            };
            text = rest;
            value
        } else {
            let end = text.find([',', ' ', '\t']).unwrap_or(text.len());
            let value = &text[..end];
            text = &text[end..];
            value
        };
        match key.to_ascii_lowercase().as_str() {
            "collection" | "tvg-collection" => result.collection = label(value).unwrap_or_default(),
            "collection-order" | "tvg-part" => result.part = value.trim(),
            "tvg-id" => result.guide_id = value.trim(),
            "tvg-logo" => result.logo = value,
            "tvg-name" => result.name = label(value).unwrap_or_default(),
            "group-title" => result.category = label(value).unwrap_or_default(),
            "tvg-type" | "type" => {
                result.movie = matches!(value.to_ascii_lowercase().as_str(), "movie" | "vod")
            }
            _ => (),
        }
    }
    result
}

fn fingerprint(fields: &[&str]) -> String {
    let mut hash = Sha256::new();
    for field in fields {
        hash.update(field.as_bytes());
        hash.update([0]);
    }
    let mut id = String::with_capacity(64);
    for byte in hash.finalize() {
        let _ = write!(id, "{byte:02x}");
    }
    id
}

/// Guide address in the `#EXTM3U` line. Some lists announce several, separated by commas.
fn guide_url(header: &str, base: Option<&Url>) -> Option<String> {
    let lower = header.to_ascii_lowercase();
    let start = ["url-tvg=", "tvg-url="]
        .iter()
        .find_map(|key| lower.find(key).map(|at| at + key.len()))?;
    let value = header.get(start..)?;
    let value = match value.chars().next()? {
        quote @ ('"' | '\'') => value[1..].split(quote).next()?,
        _ => value.split_whitespace().next()?,
    };
    value
        .split(',')
        .find_map(|url| http_url(url.trim(), base))
        .map(Into::into)
}

fn playlist(bytes: Vec<u8>, base: Option<&Url>) -> Result<Catalog> {
    let text = String::from_utf8(bytes).unwrap_or_else(|e| {
        encoding_rs::WINDOWS_1252
            .decode(e.as_bytes())
            .0
            .into_owned()
    });
    let mut items = Vec::new();
    let mut seen = HashSet::new();
    let mut guides = HashMap::new();
    let mut metadata = Tags::default();
    let mut declared = false;
    let mut guide = None;
    for line in text
        .trim_start_matches('\u{feff}')
        .lines()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if line.starts_with('#') {
            let (tag, value) = line.split_once(':').unwrap_or((line, ""));
            match tag.to_ascii_uppercase().as_str() {
                "#EXT-X-STREAM-INF"
                | "#EXT-X-TARGETDURATION"
                | "#EXT-X-MEDIA-SEQUENCE"
                | "#EXT-X-I-FRAME-STREAM-INF" => return Err("hls"),
                _ if tag
                    .get(..7)
                    .is_some_and(|t| t.eq_ignore_ascii_case("#EXTM3U")) =>
                {
                    declared = true;
                    guide = guide.or_else(|| guide_url(line, base));
                }
                "#EXTINF" => {
                    declared = true;
                    metadata = tags(value)
                }
                "#EXTGRP" => metadata.category = label(value).unwrap_or_default(),
                _ => (),
            }
            continue;
        }
        let meta = std::mem::take(&mut metadata);
        // Plain URL lists are supported, but never resolve an HTML error page as relative paths.
        if !declared && !line.starts_with("http://") && !line.starts_with("https://") {
            return Err(INVALID);
        }
        let Some(url) = http_url(line, base) else {
            continue;
        };
        let path = url.path().to_ascii_lowercase();
        let kind = if meta.movie
            || path.contains("/movie/")
            || path.contains("/series/")
            || path.ends_with(".mp4")
            || path.ends_with(".mkv")
        {
            "movie"
        } else {
            "live"
        };
        // Never expose a signed URL as an identifier. A guide ID can be reused
        // across SD and HD feeds, so retain the normalized path for variants.
        let id = fingerprint(&[
            kind,
            meta.guide_id,
            &url[..url::Position::AfterPath],
            meta.name,
        ]);
        if !seen.insert(id.clone()) || (kind == "live" && naming::separator(meta.name)) {
            continue;
        }
        if kind == "live" && !meta.guide_id.is_empty() {
            guides
                .entry(meta.guide_id)
                .and_modify(|index| *index = None)
                .or_insert(Some(items.len()));
        }
        items.push(Item {
            id,
            kind: kind.into(),
            title: if meta.name.is_empty() {
                format!("#{}", items.len() + 1)
            } else {
                meta.name.into()
            },
            category: if meta.category.is_empty() {
                "Otros".into()
            } else {
                meta.category.into()
            },
            logo: artwork(meta.logo, base),
            metadata: [("collection", meta.collection), ("part", meta.part)]
                .into_iter()
                .filter(|(_, v)| !v.is_empty())
                .map(|(k, v)| (k.to_owned(), v.to_owned()))
                .collect(),
            season: None,
            episode: None,
            description: None,
            guide: (kind == "live" && !meta.guide_id.is_empty()).then(|| meta.guide_id.to_owned()),
            url: url.into(),
        });
    }
    // Unique guide IDs survive even a provider-side rename or CDN migration.
    for (guide_id, index) in guides {
        if let Some(i) = index {
            items[i].id = fingerprint(&["guide", guide_id]);
        }
    }
    Ok(Catalog { items, guide })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader, Write},
        net::TcpListener,
        thread,
    };

    fn account(url: String) -> Source {
        Source {
            kind: "xtream".into(),
            url,
            username: "test+name".into(),
            password: "pass/with?symbols".into(),
        }
    }

    // Close the listener after a known number of requests. A detached thread
    // exits with the test process on failure instead of blocking test cleanup.
    fn provider(count: usize, handler: fn(&str) -> &'static str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        thread::spawn(move || {
            for connection in listener.incoming().take(count) {
                let mut stream = connection.unwrap();
                let mut request = BufReader::new(&stream);
                let mut first = String::new();
                request.read_line(&mut first).unwrap();
                for line in request.lines() {
                    if line.unwrap().is_empty() {
                        break;
                    }
                }
                let body = handler(first.split_whitespace().nth(1).unwrap());
                write!(
                    stream,
                    "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                    body.len(),
                    body
                )
                .unwrap();
            }
        });
        format!("http://{addr}/xtream/")
    }

    #[test]
    fn stremio_addon_uses_configured_path_and_direct_links() {
        let base = provider(6, |path| match path {
            "/xtream/token/manifest.json" => {
                r#"{"id":"test","name":"Cinema","resources":["catalog","meta",{"name":"stream"},"subtitles"],"catalogs":[{"type":"series","id":"shows"}]}"#
            }
            "/xtream/token/catalog/series/shows.json" => {
                r#"{"metas":[{"id":"tt123","name":"Costa","releaseInfo":"2024"}]}"#
            }
            "/xtream/token/meta/series/tt123.json" => {
                r#"{"meta":{"name":"Costa","videos":[{"id":"tt123:1:2","title":"Finale","season":1,"episode":2}]}}"#
            }
            "/xtream/token/stream/series/tt123:1:2.json" => {
                r#"{"streams":[{"infoHash":"bad"},{"url":"file:///bad"},{"url":"https://demo.invalid/movie.mp4"}]}"#
            }
            "/xtream/token/subtitles/series/tt123:1:2.json" => {
                r#"{"subtitles":[{"url":"https://demo.invalid/es.vtt","lang":"spa"}]}"#
            }
            _ => r#"{"streams":[{"ytId":"unsupported"}]}"#,
        });
        let url = format!("{base}token/manifest.json");
        let manifest = stremio::inspect(&url).unwrap();
        assert_eq!(manifest.resources.len(), 4);
        let rows = stremio::catalog(&url, &manifest).unwrap();
        assert_eq!(rows[0].metadata["imdb"], "tt123");
        let (_, episodes) = stremio::details(&url, "series", &rows[0].id).unwrap();
        let id = &episodes[0].id;
        assert_eq!(
            stremio::stream(&url, "series", id).unwrap(),
            "https://demo.invalid/movie.mp4"
        );
        assert_eq!(stremio::subtitles(&url, "series", id).unwrap()[0].0, "spa");
        assert_eq!(
            stremio::stream(&url, "movie", "unknown"),
            Err("unsupported_stream")
        );
        assert!(stremio::inspect("file:///manifest.json").is_err());
    }

    #[test]
    fn imports_live_vod_and_series_with_lazy_episodes() {
        let url = provider(8, |path| {
            assert!(path.starts_with(
                "/xtream/player_api.php?username=test%2Bname&password=pass%2Fwith%3Fsymbols"
            ));
            match path.split_once("&action=").map(|(_, value)| value) {
                None => {
                    r#"{"user_info":{"auth":"1","status":"Active","allowed_output_formats":["m3u8"]}}"#
                }
                Some("get_live_streams") => {
                    r#"[{"name":"TV","stream_id":1,"category_id":3,"stream_icon":"https://example.test/tv.png?token=hidden"},{"name":"Duplicate","stream_id":"1"}]"#
                }
                Some("get_vod_streams") => {
                    r#"[{"name":"Film","stream_id":"1","container_extension":"mkv","category_id":"3","added":"1640000000","backdrop_path":["/picture.jpg"]}]"#
                }
                Some("get_series") => {
                    r#"[{"name":"Show","series_id":"1","plot":"A show","cover":"https://example.test/show.jpg"}]"#
                }
                Some("get_series_info&series_id=1") => {
                    r#"{"episodes":{"10":[{"id":"19","episode_num":1}],"2":[{"id":18,"episode_num":"2","title":"Finale","container_extension":"mkv"},{"id":17,"episode_num":1}]}}"#
                }
                _ => r#"[{"category_id":"3","category_name":"Group"}]"#,
            }
        });
        let source = account(format!("{url}get.php?old=discard"));
        let rows = load(&source).unwrap().items;
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0].category, "Group");
        assert_eq!(rows[0].logo, None);
        assert_eq!(
            rows[0].url,
            format!("{url}live/test+name/pass%2Fwith%3Fsymbols/1.m3u8")
        );
        assert_eq!(rows[1].category, "Group");
        assert_eq!(rows[1].metadata["added"], "1640000000");
        assert!(rows[1].metadata["backdrop"].ends_with("/picture.jpg"));
        assert!(
            rows[1]
                .url
                .ends_with("/movie/test+name/pass%2Fwith%3Fsymbols/1.mkv")
        );
        assert_eq!(rows[2].description.as_deref(), Some("A show"));
        assert!(rows[2].url.is_empty());
        let (_, episodes) = details(&source, "series", &rows[2].id).unwrap();
        assert_eq!(episodes[0].season, Some(2));
        assert_eq!(episodes[1].episode, Some(2));
        assert_eq!(episodes[2].season, Some(10));
        assert!(
            episodes[1]
                .url
                .ends_with("/series/test+name/pass%2Fwith%3Fsymbols/18.mkv")
        );
    }

    #[test]
    fn fetches_public_vod_metadata_by_id() {
        let url = provider(1, |path| {
            assert!(path.ends_with("&action=get_vod_info&vod_id=42"));
            r#"{"info":{"genre":["Drama","Comedy"],"actors":[{"name":"Ada"},"Max"],"rating":7.8,"movie_image":"https://test.invalid/img.jpg?token=secret","backdrop_path":["/scene.jpg"],"video":{"width":1920},"audio":{"codec_name":"aac"},"plot":"Synopsis"},"movie_data":{"container_extension":"mkv","direct_source":"https://example.org/secret","year":"2024"}}"#
        });
        let (fields, items) = details(&account(url.clone()), "movie", "42").unwrap();
        assert!(items.is_empty());
        assert_eq!(fields["genre"], "Drama, Comedy");
        assert_eq!(fields["cast"], "Ada, Max");
        assert_eq!(fields["rating"], "7.8");
        assert_eq!(fields["width"], "1920");
        assert_eq!(fields["format"], "mkv");
        assert_eq!(fields["year"], "2024");
        assert_eq!(fields["audio"], "aac");
        assert!(fields["backdrop"].ends_with("/scene.jpg"));
        assert!(!fields.contains_key("poster"));
        assert!(!fields.values().any(|v| v.contains("secret")));
    }

    #[test]
    fn invalid_credentials_and_broken_catalogs_return_safe_errors() {
        let url = provider(1, |_| r#"{"user_info":{"auth":0,"message":"secret"}}"#);
        assert!(matches!(load(&account(url)), Err("unauthorized")));
        let url = provider(4, |path| {
            if path.contains("action=get_live_streams") {
                r#"[{"stream_id":1}]"#
            } else if path.contains("action=get_live_categories") {
                "[]"
            } else if path.contains("action=") {
                "<html>secret error</html>"
            } else {
                r#"{"user_info":{"auth":1}}"#
            }
        });
        assert!(matches!(load(&account(url)), Err("invalid_catalog")));
    }

    #[test]
    fn tolerates_malformed_rows_and_missing_sections() {
        let url = provider(6, |path| {
            if path.contains("action=get_live_streams") {
                r#"[{"name":"== SPORT ==","stream_id":null},7,{"name":"TV","stream_id":4}]"#
            } else if path.contains("action=get_vod_streams") {
                r#"{"1":{"name":"Film","stream_id":9}}"#
            } else if path.contains("action=get_series") {
                "null"
            } else if path.contains("action=") {
                "[]"
            } else {
                r#"{"user_info":{"auth":1,"status":"Active"}}"#
            }
        });
        let rows = load(&account(url)).unwrap().items;
        assert_eq!(rows.len(), 2);
        assert_eq!((rows[0].id.as_str(), rows[1].id.as_str()), ("4", "9"));
    }

    #[test]
    fn remote_playlist_resolves_relative_streams_and_artwork() {
        let url = provider(
            1,
            |_| "\u{feff}#EXTM3U\r\n#EXTINF:-1 tvg-logo=\"/logo.png\" group-title=\"Info, 24 horas\",Noticias, ES\r\n../streams/live.m3u8?token=test\r\n",
        );
        let source = Source {
            kind: "url".into(),
            ..account(url.clone())
        };
        let rows = load(&source).unwrap().items;
        assert_eq!(rows[0].title, "Noticias, ES");
        assert_eq!(rows[0].category, "Info, 24 horas");
        assert_eq!(
            rows[0].url,
            url.replace("xtream/", "streams/live.m3u8?token=test")
        );
        assert_eq!(rows[0].logo, Some(url.replace("xtream/", "logo.png")));
        assert!(!rows[0].id.contains("token"));
    }

    #[test]
    fn file_import_handles_cp1252_and_discards_local_resources() {
        let path = std::env::temp_dir().join(format!("htv-{}-test.m3u8", std::process::id()));
        std::fs::write(&path,b"#EXTM3U\n#EXTINF:0,File\nfile:///secret\n#EXTINF:0 tvg-name='Espa\xf1a'\n#EXTGRP:Cine\nhttps://example.test/movie/a.mkv\n").unwrap();
        let source = Source {
            kind: "file".into(),
            ..account(path.to_str().unwrap().into())
        };
        let rows = load(&source).unwrap().items;
        std::fs::remove_file(path).unwrap();
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].title, "España");
        assert_eq!(rows[0].category, "Cine");
        assert_eq!(rows[0].kind, "movie");
    }

    #[test]
    fn preserves_identity_on_signed_url_refresh_and_rejects_hls() {
        let raw = "#EXTM3U\n#EXTINF:-1 tvg-id=01,Cadena\nhttps://example.test/1?token=";
        let old = playlist(format!("{raw}old").into_bytes(), None)
            .unwrap()
            .items;
        let new = playlist(format!("{raw}new").into_bytes(), None)
            .unwrap()
            .items;
        assert_eq!(old[0].id, new[0].id);
        assert!(matches!(
            playlist(b"#EXTM3U\n#EXT-X-TARGETDURATION:5\npart.ts".into(), None),
            Err("hls")
        ));
        assert!(matches!(
            playlist(b"<html>Error</html>".into(), None),
            Err("invalid_catalog")
        ));
    }
}
