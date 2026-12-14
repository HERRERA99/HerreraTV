// SPDX-License-Identifier: GPL-3.0-or-later
//! Programme guide from XMLTV files and Xtream short listings.

use crate::{
    naming::{self, fold},
    sources::{self, Source, Xtream},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use encoding_rs::{Decoder, Encoding, UTF_8};
use flate2::bufread::MultiGzDecoder;
use quick_xml::{Reader, XmlVersion, events::BytesStart, events::Event};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    io::{self, BufRead, BufReader, Cursor, Read},
};

type Result<T> = std::result::Result<T, &'static str>;

const DOWNLOAD: u64 = 192 * 1024 * 1024;
const EXPANDED: u64 = 1536 * 1024 * 1024;
const PROGRAMMES: usize = 400_000;
const ANNOUNCED: usize = 50_000;
/// Keep what is on air, what just ended and the next day and a half.
const BEFORE: i64 = 3 * 3600;
const AFTER: i64 = 36 * 3600;
/// Listings without an end time and without a follower.
const ASSUMED: i64 = 3600;

/// A broadcast on a guide channel. Times are Unix seconds.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Programme {
    /// Folded guide identifier.
    pub channel: String,
    /// First second on air.
    pub start: i64,
    /// First second after the end.
    pub stop: i64,
    /// Programme title.
    pub title: String,
    /// Optional synopsis.
    pub description: Option<String>,
}

/// A channel that needs a guide.
#[derive(Clone, Debug)]
pub struct Channel {
    /// Identity from [`naming::channel`].
    pub key: String,
    /// Folded guide identifier from the provider.
    pub guide: Option<String>,
    /// The viewer chose this guide channel, so it is read whatever the file announces.
    pub linked: bool,
}

/// Channel found in a guide file, to be chosen by the viewer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Announced {
    /// Folded guide identifier.
    pub id: String,
    /// First name in the file, or the identifier without one.
    pub name: String,
    /// Folded names and identifier.
    pub search: String,
}

/// Relevant part of a guide file.
#[derive(Debug, Default)]
pub struct Guide {
    /// Programmes of the requested channels.
    pub programmes: Vec<Programme>,
    /// Channel keys matched by name, with their guide identifier.
    pub matches: Vec<(String, String)>,
    /// Every channel of the file, matched or not, in order of identifier.
    pub channels: Vec<Announced>,
}

/// Download the guide of a source. `url` is the address announced by a playlist.
/// Call on a worker thread.
pub fn load(source: &Source, url: Option<&str>, channels: &[Channel], now: i64) -> Result<Guide> {
    let url = match source.kind.as_str() {
        "xtream" => Xtream::new(source)?.guide()?,
        _ => sources::http_url(url.ok_or("no_guide")?, None).ok_or("no_guide")?,
    };
    let body = sources::open(&sources::client(&url), &url, DOWNLOAD)?;
    parse(BufReader::with_capacity(64 * 1024, body), channels, now)
}

/// Current and next programmes of one Xtream channel, for providers without a guide file.
pub fn short(source: &Source, media: &str, channel: &str) -> Result<Vec<Programme>> {
    let listings: Value = Xtream::new(source)?.request("get_short_epg", Some(media))?;
    let text = |value: &Value| {
        let bytes = STANDARD.decode(value.as_str()?.trim()).ok()?;
        clean(&String::from_utf8_lossy(&bytes), 600)
    };
    let seconds = |value: &Value| {
        value
            .as_i64()
            .or_else(|| value.as_str()?.trim().parse().ok())
    };
    Ok(listings["epg_listings"]
        .as_array()
        .map(Vec::as_slice)
        .unwrap_or_default()
        .iter()
        .take(24)
        .filter_map(|row| {
            let start = seconds(&row["start_timestamp"])?;
            let stop = seconds(&row["stop_timestamp"])?;
            Some(Programme {
                channel: channel.to_owned(),
                start,
                stop,
                title: text(&row["title"])?,
                description: text(&row["description"]),
            })
            .filter(|p| p.start < p.stop)
        })
        .collect())
}

/// Read XMLTV, plain or gzipped, keeping only the requested channels near `now`.
pub fn parse(mut input: impl BufRead, channels: &[Channel], now: i64) -> Result<Guide> {
    let gzip = input
        .fill_buf()
        .map_err(|_| "network")?
        .starts_with(b"\x1f\x8b");
    if gzip {
        scan(MultiGzDecoder::new(input).take(EXPANDED), channels, now)
    } else {
        scan(input.take(EXPANDED), channels, now)
    }
}

struct Index {
    wanted: HashSet<String>,
    matches: Vec<(String, String)>,
}

impl Index {
    /// Prefer the provider's identifier. Match by name only when the country agrees or a
    /// single guide channel has that name: a wrong programme is worse than none.
    fn new(channels: &[Channel], known: &Known) -> Self {
        let listed = |id: &&String| known.ids.is_empty() || known.ids.contains(*id);
        let mut wanted = HashSet::new();
        let mut matches = Vec::new();
        // One source with a valid identifier is enough for its channel.
        let mut seen = HashSet::new();
        for channel in channels {
            if channel.linked {
                wanted.extend(channel.guide.clone());
            } else if let Some(id) = channel.guide.as_ref().filter(listed) {
                wanted.insert(id.clone());
                seen.insert(&channel.key);
            }
        }
        for channel in channels.iter().filter(|c| !c.linked) {
            if !seen.insert(&channel.key) {
                continue;
            }
            let Some((country, name)) = channel.key.split_once(':') else {
                continue;
            };
            let Some(candidates) = known.names.get(name) else {
                continue;
            };
            let exact = candidates
                .iter()
                .find(|(_, place)| place.is_some_and(|p| p == country));
            let found = exact.or_else(|| match candidates.as_slice() {
                [only] if only.1.is_none() || country.is_empty() => Some(only),
                _ => None,
            });
            if let Some((id, _)) = found {
                wanted.insert(id.clone());
                matches.push((channel.key.clone(), id.clone()));
            }
        }
        Self { wanted, matches }
    }
}

#[derive(Default)]
struct Known {
    ids: HashSet<String>,
    names: HashMap<String, Vec<(String, Option<&'static str>)>>,
    announced: BTreeMap<String, Announced>,
}

impl Known {
    /// Some files list programmes without describing their channels first.
    fn announce(&mut self, id: &str, label: &str, names: &[String]) {
        if id.is_empty() || self.announced.contains_key(id) || self.announced.len() >= ANNOUNCED {
            return;
        }
        let name = names.first().map_or(label, String::as_str);
        let mut search = fold(&names.join(" "));
        search.push(' ');
        search.push_str(id);
        self.announced.insert(
            id.to_owned(),
            Announced {
                id: id.to_owned(),
                name: name.to_owned(),
                search,
            },
        );
    }

    fn add(&mut self, id: &str, names: &[String]) {
        let label = id;
        let id = fold(id);
        if id.is_empty() {
            return;
        }
        self.announce(&id, label, names);
        // Identifiers often look like `La1.es`.
        let (stem, place) = id.rsplit_once('.').unwrap_or((&id, ""));
        let place = naming::country(place);
        for label in names.iter().map(String::as_str).chain([stem]) {
            let name = naming::channel(label, "");
            let Some((_, key)) = name.key.split_once(':') else {
                continue;
            };
            let entries = self.names.entry(key.to_owned()).or_default();
            if !key.is_empty() && !entries.iter().any(|(other, _)| *other == id) {
                entries.push((id.clone(), name.locale.or(place)));
            }
        }
        self.ids.insert(id);
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Field {
    None,
    Name,
    Title,
    Description,
}

fn scan(input: impl Read, channels: &[Channel], now: i64) -> Result<Guide> {
    let mut reader = Reader::from_reader(BufReader::with_capacity(64 * 1024, Utf8::new(input)?));
    reader.config_mut().check_end_names = false;
    let mut buffer = Vec::new();
    let mut known = Known::default();
    let mut index: Option<Index> = None;
    let mut channel = String::new();
    let mut names: Vec<String> = Vec::new();
    let mut current: Option<Programme> = None;
    let mut programmes: Vec<Programme> = Vec::new();
    let mut field = Field::None;
    let mut text = String::new();
    let mut recognized = false;
    loop {
        buffer.clear();
        // A truncated download still has useful listings.
        let event = match reader.read_event_into(&mut buffer) {
            Ok(Event::Eof) | Err(_) => break,
            Ok(event) => event,
        };
        match event {
            Event::Start(tag) => match tag.name().as_ref() {
                "tv" => recognized = true,
                "channel" => {
                    channel = attribute(&tag, "id").unwrap_or_default();
                    names.clear();
                }
                "display-name" => field = Field::Name,
                "programme" => {
                    let index = index.get_or_insert_with(|| Index::new(channels, &known));
                    let label = attribute(&tag, "channel").unwrap_or_default();
                    let id = fold(&label);
                    known.announce(&id, &label, &[]);
                    current = programme(&tag, id, index, now);
                }
                "title" if current.as_ref().is_some_and(|p| replaces(&tag, &p.title)) => {
                    field = Field::Title;
                }
                "desc"
                    if current.as_ref().is_some_and(|p| {
                        replaces(&tag, p.description.as_deref().unwrap_or_default())
                    }) =>
                {
                    field = Field::Description;
                }
                _ => (),
            },
            Event::Empty(tag) if tag.name().as_ref() == "channel" => {
                known.add(&attribute(&tag, "id").unwrap_or_default(), &[]);
            }
            Event::Text(part) if field != Field::None => text.push_str(&part),
            Event::CData(part) if field != Field::None => text.push_str(&part),
            Event::GeneralRef(part) if field != Field::None => {
                let character = part.resolve_char_ref().ok().flatten();
                text.push(character.unwrap_or(match part.as_ref() {
                    "amp" => '&',
                    "lt" => '<',
                    "gt" => '>',
                    "quot" => '"',
                    "apos" => '\'',
                    _ => ' ',
                }));
            }
            Event::End(tag) => match tag.name().as_ref() {
                "channel" => known.add(&channel, &names),
                "display-name" | "title" | "desc" => {
                    let value = clean(&text, 600);
                    match (field, &mut current) {
                        (Field::Name, _) => names.extend(value),
                        (Field::Title, Some(p)) => p.title = value.unwrap_or_default(),
                        (Field::Description, Some(p)) => p.description = value,
                        _ => (),
                    }
                    field = Field::None;
                    text.clear();
                }
                "programme" => {
                    if let Some(p) = current.take().filter(|p| !p.title.is_empty()) {
                        programmes.push(p);
                        if programmes.len() >= PROGRAMMES {
                            break;
                        }
                    }
                }
                _ => (),
            },
            _ => (),
        }
    }
    if !recognized {
        return Err("invalid_guide");
    }
    programmes.sort_by(|a, b| (&a.channel, a.start).cmp(&(&b.channel, b.start)));
    programmes.dedup_by(|b, a| a.channel == b.channel && a.start == b.start);
    for i in 0..programmes.len() {
        let next = programmes
            .get(i + 1)
            .filter(|n| n.channel == programmes[i].channel)
            .map(|n| n.start);
        let p = &mut programmes[i];
        if p.stop <= p.start {
            p.stop = next.unwrap_or(p.start + ASSUMED);
        } else if let Some(next) = next {
            // Overlaps would show two programmes at once.
            p.stop = p.stop.min(next);
        }
    }
    programmes.retain(|p| p.stop > now - BEFORE);
    Ok(Guide {
        programmes,
        matches: index.map(|i| i.matches).unwrap_or_default(),
        channels: known.announced.into_values().collect(),
    })
}

fn attribute(tag: &BytesStart<'_>, name: &str) -> Option<String> {
    let value = tag.try_get_attribute(name).ok()??;
    let value = value.normalized_value(XmlVersion::Implicit1_0).ok()?;
    Some(value.into_owned())
}

/// Take the first text, or a later one in Spanish.
fn replaces(tag: &BytesStart<'_>, current: &str) -> bool {
    current.is_empty() || attribute(tag, "lang").is_some_and(|l| l.starts_with("es"))
}

fn programme(tag: &BytesStart<'_>, channel: String, index: &Index, now: i64) -> Option<Programme> {
    if !index.wanted.contains(&channel) {
        return None;
    }
    let start = timestamp(&attribute(tag, "start")?)?;
    let stop = attribute(tag, "stop").and_then(|s| timestamp(&s));
    if start > now + AFTER || stop.unwrap_or(start + 12 * 3600) < now - BEFORE {
        return None;
    }
    Some(Programme {
        channel,
        start,
        stop: stop.unwrap_or_default(),
        title: String::new(),
        description: None,
    })
}

fn clean(raw: &str, limit: usize) -> Option<String> {
    let text = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    (!text.is_empty()).then(|| text.chars().take(limit).collect())
}

/// XMLTV time: `20261213210000 +0100`. The offset defaults to UTC and seconds are optional.
fn timestamp(raw: &str) -> Option<i64> {
    let raw = raw.trim();
    let digits = raw.bytes().take_while(u8::is_ascii_digit).count();
    let (date, zone) = raw.split_at(digits);
    if date.len() < 12 {
        return None;
    }
    let part = |from: usize, to: usize| date.get(from..to)?.parse::<i64>().ok();
    let (year, month, day) = (part(0, 4)?, part(4, 6)?, part(6, 8)?);
    let seconds =
        part(8, 10)? * 3600 + part(10, 12)? * 60 + part(12, 14).unwrap_or_default().min(59);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return None;
    }
    // Days from the civil calendar, counting years from March.
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let year_of_era = y.rem_euclid(400);
    let day_of_year = (153 * ((month + 9) % 12) + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    let days = era * 146_097 + day_of_era - 719_468;
    let zone = zone.trim();
    let offset = match zone.as_bytes().first() {
        Some(sign @ (b'+' | b'-')) => {
            let digits = zone[1..].replace(':', "");
            let hours = digits.get(0..2)?.parse::<i64>().ok()?;
            let minutes = digits.get(2..4).unwrap_or("0").parse::<i64>().ok()?;
            let offset = hours * 3600 + minutes * 60;
            if *sign == b'-' { -offset } else { offset }
        }
        _ => 0,
    };
    Some(days * 86_400 + seconds - offset)
}

/// Decode the declared encoding and replace invalid bytes, common in provider guides.
struct Utf8<R> {
    inner: io::Chain<Cursor<Vec<u8>>, R>,
    decoder: Decoder,
    raw: Box<[u8]>,
    from: usize,
    to: usize,
    last: bool,
    done: bool,
}

impl<R: Read> Utf8<R> {
    fn new(mut inner: R) -> Result<Self> {
        let mut head = Vec::new();
        inner
            .by_ref()
            .take(256)
            .read_to_end(&mut head)
            .map_err(|_| "network")?;
        let declared = String::from_utf8_lossy(&head);
        let encoding = declared
            .split_once("encoding=")
            .and_then(|(_, rest)| rest.get(1..)?.split(['"', '\'']).next())
            .and_then(|label| Encoding::for_label(label.as_bytes()))
            .unwrap_or(UTF_8);
        Ok(Self {
            decoder: encoding.new_decoder(),
            inner: Cursor::new(head).chain(inner),
            raw: vec![0; 32 * 1024].into(),
            from: 0,
            to: 0,
            last: false,
            done: false,
        })
    }
}

impl<R: Read> Read for Utf8<R> {
    fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
        while !self.done {
            if self.from == self.to && !self.last {
                self.from = 0;
                self.to = self.inner.read(&mut self.raw)?;
                self.last = self.to == 0;
            }
            let (result, read, written, _) =
                self.decoder
                    .decode_to_utf8(&self.raw[self.from..self.to], out, self.last);
            self.from += read;
            self.done = self.last && result == encoding_rs::CoderResult::InputEmpty;
            if written > 0 {
                return Ok(written);
            }
        }
        Ok(0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    const NOW: i64 = 1_797_192_000; // 2026-12-13 20:00:00 UTC

    fn wanted(label: &str, guide: Option<&str>) -> Channel {
        Channel {
            key: naming::channel(label, "").key,
            guide: guide.map(fold),
            linked: false,
        }
    }

    const XML: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE tv SYSTEM "xmltv.dtd">
<tv>
 <channel id="La1.es"><display-name>La 1</display-name><icon src="x"/></channel>
 <channel id="tnt.fr"><display-name>TNT</display-name></channel>
 <channel id="tnt.us"><display-name>TNT</display-name></channel>
 <channel id="other"><display-name>Otra</display-name></channel>
 <programme start="20261213203000 +0100" stop="20261213221000 +0100" channel="La1.es">
  <title lang="en">News</title><title lang="es">Telediario &amp; m&#225;s</title>
  <desc lang="es"><![CDATA[Toda la  actualidad]]></desc>
 </programme>
 <programme start="20261213221000 +0100" channel="La1.es"><title>Cine</title></programme>
 <programme start="20261220221000 +0100" channel="La1.es"><title>Lejano</title></programme>
 <programme start="20261213200000" stop="20261213210000" channel="tnt.us"><title>Film</title></programme>
 <programme start="20261213200000" stop="20261213210000" channel="other"><title>X</title></programme>
</tv>"#;

    #[test]
    fn matches_ids_and_names_without_guessing_between_countries() {
        let channels = [
            wanted("ES: LA 1 FHD", Some("LA1.ES")),
            wanted("US: TNT HD", None),
            wanted("IT: TNT", None),
        ];
        let guide = parse(XML.as_bytes(), &channels, NOW).unwrap();
        let titles = guide
            .programmes
            .iter()
            .map(|p| p.title.as_str())
            .collect::<Vec<_>>();
        assert_eq!(titles, ["Telediario & más", "Cine", "Film"]);
        let first = &guide.programmes[0];
        assert_eq!(first.start, NOW - 1800);
        assert_eq!(first.stop, guide.programmes[1].start);
        assert_eq!(first.description.as_deref(), Some("Toda la actualidad"));
        assert_eq!(guide.programmes[1].stop, first.stop + ASSUMED);
        assert_eq!(guide.matches, [("US:tnt".to_owned(), "tnt.us".to_owned())]);
        // A stale identifier falls back to the name.
        let guide = parse(XML.as_bytes(), &[wanted("ES: LA 1", Some("gone"))], NOW).unwrap();
        assert_eq!(guide.matches[0].1, "la1.es");
    }

    #[test]
    fn reads_channels_linked_by_the_viewer_and_lists_the_rest() {
        let link = |id: &str| Channel {
            key: String::new(),
            guide: Some(id.into()),
            linked: true,
        };
        // Programmes whose channel is not described can be linked too.
        let xml = XML.replace(
            r#"<channel id="other"><display-name>Otra</display-name></channel>"#,
            "",
        );
        let channels = [wanted("ES: LA 1", None), link("other"), link("gone")];
        let guide = parse(xml.as_bytes(), &channels, NOW).unwrap();
        assert!(guide.programmes.iter().any(|p| p.channel == "other"));
        assert_eq!(guide.matches, [("ES:la1".to_owned(), "la1.es".to_owned())]);
        let found = guide
            .channels
            .iter()
            .map(|c| (c.id.as_str(), c.name.as_str()))
            .collect::<Vec<_>>();
        assert_eq!(
            found,
            [
                ("la1.es", "La 1"),
                ("other", "other"),
                ("tnt.fr", "TNT"),
                ("tnt.us", "TNT"),
            ]
        );
        assert_eq!(guide.channels[0].search, "la 1 la1.es");
    }

    #[test]
    fn keeps_real_durations_when_the_clocks_change() {
        // Madrid repeats the hour from 02:00 to 03:00 in autumn and skips it in spring.
        let autumn = [
            "20261025010000 +0200",
            "20261025020000 +0200",
            "20261025020000 +0100",
            "20261025030000 +0100",
        ];
        let spring = [
            "20270328000000 +0100",
            "20270328010000 +0100",
            "20270328030000 +0200",
            "20270328040000 +0200",
        ];
        for times in [autumn, spring] {
            let rows = times.windows(2).map(|t| {
                let (start, stop) = (t[0], t[1]);
                format!(
                    r#"<programme start="{start}" stop="{stop}" channel="la1"><title>X</title></programme>"#
                )
            });
            let xml = format!("<tv>{}</tv>", rows.collect::<String>());
            let channels = [wanted("ES: LA 1", Some("la1"))];
            let now = timestamp(times[0]).unwrap();
            let list = parse(xml.as_bytes(), &channels, now).unwrap().programmes;
            let starts = list.iter().map(|p| p.start - now).collect::<Vec<_>>();
            assert_eq!(starts, [0, 3600, 7200]);
            assert!(list.iter().all(|p| p.stop - p.start == 3600));
        }
    }

    #[test]
    fn reads_gzip_legacy_encodings_and_truncated_files() {
        let channels = [wanted("ES: LA 1", None)];
        let mut gzip = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::fast());
        gzip.write_all(XML.as_bytes()).unwrap();
        let bytes = gzip.finish().unwrap();
        assert_eq!(
            parse(bytes.as_slice(), &channels, NOW)
                .unwrap()
                .programmes
                .len(),
            2
        );
        let cut = &XML[..XML.find("<title>Cine").unwrap()];
        assert_eq!(
            parse(cut.as_bytes(), &channels, NOW)
                .unwrap()
                .programmes
                .len(),
            1
        );
        let latin = XML
            .replace("UTF-8", "ISO-8859-1")
            .replace("m&#225;s", "m@s")
            .bytes()
            .map(|b| if b == b'@' { 0xe1 } else { b })
            .collect::<Vec<_>>();
        assert_eq!(
            parse(latin.as_slice(), &channels, NOW).unwrap().programmes[0].title,
            "Telediario & más"
        );
        assert!(matches!(
            parse(b"<html>Denied</html>".as_slice(), &channels, NOW),
            Err("invalid_guide")
        ));
    }

    #[test]
    fn converts_times_to_utc() {
        assert_eq!(timestamp("20261213210000 +0100"), Some(NOW));
        assert_eq!(timestamp("202612132000"), Some(NOW));
        assert_eq!(timestamp("20261213143000 -05:30"), Some(NOW));
        assert_eq!(timestamp("19700101000000"), Some(0));
        assert_eq!(timestamp("20240229000000"), Some(1_709_164_800));
        assert_eq!(timestamp("20261313210000"), None);
        assert_eq!(timestamp("mañana"), None);
    }
}
