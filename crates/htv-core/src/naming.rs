// SPDX-License-Identifier: GPL-3.0-or-later
//! Readable titles, languages, genres and channel identities from provider labels.
//!
//! Catalogs pack this data in the name: `ES: LA 1 FHD`, `FR: Synonymes (2019)`. The rules
//! only trust unambiguous marks and leave everything else in the title untouched.

use unicode_normalization::{UnicodeNormalization, char::is_combining_mark};

/// What a provider label says about a title or a channel.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Name {
    /// Title without country prefix, year and quality marks.
    pub title: String,
    /// ISO 639 language of a title (`es`) or ISO 3166 country of a channel (`ES`).
    pub locale: Option<&'static str>,
    /// Release year.
    pub year: Option<u16>,
    /// Nominal vertical resolution.
    pub height: Option<u16>,
    /// Equal for every source of a channel and every edition of a title.
    pub key: String,
    /// The label marks adult content.
    pub adult: bool,
}

/// Lowercase text without accents, for searching and matching.
#[must_use]
pub fn fold(value: &str) -> String {
    value
        .trim()
        .nfd()
        .filter(|c| !is_combining_mark(*c))
        .flat_map(char::to_lowercase)
        .collect()
}

type Table = &'static [(&'static str, &'static str)];

const LANGUAGES: Table = &[
    ("es", "es spa esp espanol castellano spanish spain espana"),
    ("es-mx", "lat latino latam mx mex mexico"),
    ("ca", "cat catalan catala valenciano"),
    ("gl", "glg gl gallego galego galician"),
    ("eu", "eus baq eu euskera euskara vasco basque"),
    (
        "en",
        "en eng english ingles englich uk us usa gb anglais englisch inglese",
    ),
    (
        "fr",
        "fr fra fre french frances francais france vf franzosisch francese",
    ),
    (
        "de",
        "de deu ger german aleman deutsch germany alemania allemand tedesco",
    ),
    ("it", "it ita italian italiano italy italia italien"),
    (
        "pt",
        "pt por portuguese portugues portugais portugal portugiesisch",
    ),
    ("pt-br", "br bra brazil brasil brazilian ptbr pob"),
    ("nl", "nl nld dut dutch holandes nederlands netherlands"),
    ("pl", "pl pol polish polaco polski poland polonia"),
    ("ro", "ro ron rum romanian rumano romania"),
    ("ru", "ru rus russian ruso russia rusia"),
    ("uk", "ukr ukrainian ucraniano ukraine"),
    ("tr", "tr tur turkish turco turkey turquia"),
    ("ar", "ar ara arabic arabe arab"),
    ("el", "gr ell gre el greek griego greece grecia"),
    ("sv", "sv swe swedish sueco sweden"),
    ("da", "da dan danish danes denmark"),
    ("no", "no nor nob nno norwegian noruego norway"),
    ("fi", "fi fin finnish finlandes finland"),
    ("cs", "cz cs ces cze czech checo"),
    ("sk", "sk slk slo slovak eslovaco"),
    ("hu", "hu hun hungarian hungaro"),
    ("bg", "bg bul bulgarian bulgaro"),
    ("hr", "hr hrv croatian croata"),
    ("sr", "sr rs srp serbian serbio"),
    ("sq", "al sq sqi alb albanian albanes"),
    ("he", "he heb hebrew hebreo"),
    ("fa", "fa fas per persian persa farsi"),
    ("hi", "hi hin hindi india"),
    ("ja", "jp ja jpn japanese japones japan"),
    ("ko", "kr ko kor korean coreano korea"),
    ("zh", "cn zh zho chi chinese chino china mandarin"),
    ("th", "th tha thai tailandes"),
    ("vi", "vn vi vie vietnamese vietnamita"),
    ("id", "id ind indonesian indonesio"),
];

const COUNTRIES: Table = &[
    ("ES", "es esp spain espana"),
    ("GB", "uk gb en eng england english"),
    ("US", "us usa"),
    ("FR", "fr fra france"),
    ("DE", "de ger germany deutschland alemania"),
    ("AT", "at aut austria"),
    ("CH", "ch sui swiss suisse schweiz switzerland suiza"),
    ("BE", "be bel belgium belguim belgique belgica"),
    ("NL", "nl ned netherlands holanda"),
    ("PT", "pt por portugal"),
    ("BR", "br bra brazil brasil"),
    ("IT", "it ita italy italia"),
    ("PL", "pl pol poland polonia"),
    ("RO", "ro rou romania rumania"),
    ("QA", "qa qatar"),
    ("AR", "ar arg argentina"),
    ("CO", "co col colombia"),
    ("VE", "ve ven venezuela"),
    ("MX", "mx mex mexico"),
    ("CL", "cl chl chile"),
    ("PE", "pe peru"),
    ("EC", "ec ecu ecuador"),
    ("UY", "uy uru uruguay"),
    ("DO", "do dominicana"),
    ("AL", "al alb albania"),
    ("GR", "gr gre greece grecia"),
    ("TR", "tr tur turkey turquia"),
    ("CZ", "cz cze tchek czech chequia"),
    ("SK", "sk svk slovakia"),
    ("HU", "hu hun hungary hungria"),
    ("BG", "bg bul bulgaria"),
    ("RS", "rs srb serbia"),
    ("HR", "hr cro croatia croacia"),
    ("SE", "se swe sweden suecia"),
    ("DK", "dk den denmark dinamarca"),
    ("NO", "no nor norway noruega"),
    ("FI", "fi fin finland finlandia"),
    ("RU", "ru rus russia rusia"),
    ("UA", "ua ukr ukraine ucrania"),
    ("MA", "ma mar morocco marruecos maroc"),
    ("DZ", "dz alg algeria argelia algerie"),
    ("TN", "tn tun tunisia tunez tunisie"),
    ("EG", "eg egy egypt egipto"),
    ("SA", "sa ksa saudi"),
    ("AE", "ae uae emirates"),
    ("IN", "in ind india"),
    ("IE", "ie irl ireland irlanda"),
    ("CA", "ca can canada"),
    ("AU", "au aus australia"),
    ("JP", "jp jpn japan japon"),
    ("KR", "kr kor korea corea"),
    ("CN", "cn chn china"),
];

const GENRES: Table = &[
    ("accion", "accion action aktion azione acao"),
    (
        "aventura",
        "aventura aventuras adventure aventure abenteuer avventura",
    ),
    (
        "animacion",
        "animacion animation anime animazione animacao dibujos",
    ),
    ("biografia", "biografia biography biopic biographie"),
    ("belico", "belico belica guerra war guerre krieg kriegsfilm"),
    (
        "ciencia-ficcion",
        "ciencia_ficcion sci_fi scifi science_fiction fantascienza ficcao_cientifica",
    ),
    (
        "comedia",
        "comedia comedias comedy comedie komodie commedia humor",
    ),
    (
        "crimen",
        "crimen crime krimi crimine policiaca policiaco policial policier",
    ),
    ("deporte", "deporte deportes sport sports"),
    (
        "documental",
        "documental documentales documentary documentaire documentaires documentario dokumentation dokumentarfilm",
    ),
    ("drama", "drama dramas drame dramma"),
    (
        "familia",
        "familia family familial familie famiglia infantil infantiles kids ninos enfants kinder bambini",
    ),
    ("fantasia", "fantasia fantasy fantastique fantastico"),
    (
        "historia",
        "historia historico historica history histoire historie storia",
    ),
    (
        "misterio",
        "misterio mystery mystere mistero intriga mysterium",
    ),
    ("musica", "musica musical musicales music musique musik"),
    ("reality", "reality telerrealidad realidad concurso talk"),
    (
        "romance",
        "romance romantica romantico romantique liebesfilm",
    ),
    ("suspense", "suspense suspenso thriller"),
    ("telenovela", "telenovela telenovelas novela soap"),
    ("terror", "terror horror horreur orrore miedo"),
    ("western", "western oeste"),
];

fn lookup(table: Table, word: &str) -> Option<&'static str> {
    table
        .iter()
        .find(|(_, aliases)| aliases.split(' ').any(|alias| alias == word))
        .map(|(code, _)| *code)
}

fn words(value: &str) -> Vec<String> {
    fold(value)
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(str::to_owned)
        .collect()
}

/// ISO 3166 code for a country code or name.
#[must_use]
pub fn country(raw: &str) -> Option<&'static str> {
    lookup(COUNTRIES, &fold(raw))
}

/// ISO 639 code for a language tag or name in several languages.
#[must_use]
pub fn language(raw: &str) -> Option<&'static str> {
    let tag = fold(raw);
    if matches!(tag.as_str(), "es-mx" | "es-419" | "es-la") {
        return Some("es-mx");
    }
    if matches!(tag.as_str(), "pt-br" | "pt_br") {
        return Some("pt-br");
    }
    words(&tag).iter().find_map(|w| lookup(LANGUAGES, w))
}

/// Canonical language codes in a list such as `spa, eng`, without repetitions.
#[must_use]
pub fn languages(raw: &str) -> Vec<&'static str> {
    let mut result = Vec::new();
    for code in raw.split([',', '/', '|', ';']).filter_map(language) {
        if !result.contains(&code) {
            result.push(code);
        }
    }
    result
}

/// Canonical genre keys named by a provider genre list or group.
#[must_use]
pub fn genres(raw: &str) -> Vec<&'static str> {
    let words = words(raw);
    let pairs = words.windows(2).map(|w| w.join("_")).collect::<Vec<_>>();
    GENRES
        .iter()
        .filter(|(_, aliases)| {
            aliases
                .split(' ')
                .any(|a| words.iter().chain(&pairs).any(|w| w == a))
        })
        .map(|(key, _)| *key)
        .collect()
}

/// Rows such as `====== SPORT ======` that panels use as visual dividers.
#[must_use]
pub fn separator(title: &str) -> bool {
    let mut chars = title.trim().chars();
    let Some(first) = chars.next() else {
        return true;
    };
    !first.is_alphanumeric()
        && !matches!(first, '¡' | '¿' | '(' | '[' | '"' | '\'' | '«' | '.')
        && chars.next() == Some(first)
}

fn adult(prefix: Option<&str>, category: &str) -> bool {
    prefix == Some("XXX")
        || category.contains("18+")
        || category.contains("+18")
        || words(category).iter().any(|w| {
            matches!(
                w.as_str(),
                "xxx" | "adult" | "adults" | "adulto" | "adultos" | "porn" | "porno" | "erotic"
            )
        })
}

/// Split `ES: Title`, `[ES] Title` or `|ES| Title`. Only known uppercase codes count, so
/// `It: bienvenidos a Derry` stays whole.
fn prefix(title: &str) -> (Option<&str>, &str) {
    let text = title
        .trim_start()
        .trim_start_matches(['|', '[', '(', '┃', ' ']);
    let end = text
        .find(|c: char| !c.is_ascii_uppercase())
        .unwrap_or(text.len());
    let (code, rest) = text.split_at(end);
    let after = rest.trim_start();
    let known = || {
        let word = code.to_ascii_lowercase();
        code == "XXX" || lookup(LANGUAGES, &word).is_some() || lookup(COUNTRIES, &word).is_some()
    };
    let mark = after.starts_with([':', '|', ']', ')', '┃'])
        || (after.starts_with("- ") && rest.starts_with(' '));
    if !(2..=4).contains(&code.len()) || !mark || !known() {
        return (None, title.trim());
    }
    let rest = after.trim_start_matches([':', '|', ']', ')', '┃', '-', ' ']);
    if rest.is_empty() {
        return (None, title.trim());
    }
    (Some(code), rest)
}

fn height(token: &str) -> Option<u16> {
    Some(match token {
        "8k" | "4320p" => 4320,
        "4k" | "uhd" | "2160p" => 2160,
        "fhd" | "fullhd" | "1080p" | "1080i" | "1080" => 1080,
        "hd" | "720p" | "720" => 720,
        "sd" | "576p" | "480p" => 576,
        _ => return None,
    })
}

/// Codec, route and backup marks tell apart the sources of one channel, not channels.
fn variant(token: &str) -> bool {
    matches!(
        token,
        "hevc"
            | "h265"
            | "h264"
            | "x265"
            | "x264"
            | "avc"
            | "hdr"
            | "hdr10"
            | "sdr"
            | "raw"
            | "hq"
            | "lq"
            | "vip"
            | "50fps"
            | "60fps"
            | "25fps"
            | "backup"
            | "bkp"
            | "satelite"
            | "satellite"
            | "sat"
            | "febra"
            | "fibra"
            | "fiber"
            | "cable"
    )
}

/// Remove provider wrappers and technical bundles while preserving edition labels.
/// The original provider string remains available for search and playback choices.
#[must_use]
pub fn clean_label(label: &str) -> String {
    let mut rest = label.trim();
    while let Some((tag, after)) = rest.split_once([':', '|', '┃']) {
        let marker = tag.trim().trim_matches(['[', ']']);
        if !matches!(marker, "VOD" | "IPTV" | "LIVE" | "TV" | "MOVIES" | "SERIES")
            || after.trim().is_empty()
        {
            break;
        }
        rest = after.trim();
    }
    let mut output = String::new();
    while let Some(start) = rest.find(['[', '(']) {
        output.push_str(&rest[..start]);
        let close = if rest.as_bytes()[start] == b'[' {
            ']'
        } else {
            ')'
        };
        rest = &rest[start..];
        let Some(end) = rest.find(close) else {
            break;
        };
        let group = &rest[1..end];
        let marks = group
            .split([' ', '/', ',', '|'])
            .filter(|s| !s.is_empty())
            .map(|s| fold(s).replace(['.', '-'], ""))
            .collect::<Vec<_>>();
        let technical = |word: &str| {
            variant(word)
                || matches!(
                    word,
                    "webdl"
                        | "webrip"
                        | "bluray"
                        | "bdrip"
                        | "remux"
                        | "aac"
                        | "ac3"
                        | "eac3"
                        | "dts"
                        | "10bit"
                )
        };
        if !marks.is_empty() && marks.iter().all(|w| technical(w) || height(w).is_some()) {
            if let Some(h) = marks.iter().filter_map(|s| height(s)).max() {
                output.push_str(&format!(" [{h}p] "));
            } else {
                output.push(' ');
            }
        } else {
            output.push_str(&rest[..=end]);
        }
        rest = &rest[end + 1..];
    }
    output.push_str(rest);
    let cleaned = output.split_whitespace().collect::<Vec<_>>().join(" ");
    if cleaned.is_empty() {
        label.trim().to_owned()
    } else {
        cleaned
    }
}

/// Describe a live channel. Sources of one channel share the key.
#[must_use]
pub fn channel(label: &str, category: &str) -> Name {
    let (code, rest) = prefix(label);
    let locale = code
        .and_then(|c| lookup(COUNTRIES, &c.to_ascii_lowercase()))
        .or_else(|| {
            words(category)
                .iter()
                .filter(|w| w.len() > 3 || matches!(w.as_str(), "uk" | "usa"))
                .find_map(|w| lookup(COUNTRIES, w))
        });
    let mut quality = None;
    let mut kept: Vec<&str> = Vec::new();
    let mut key = String::new();
    let mut tokens = rest.split_whitespace().peekable();
    while let Some(token) = tokens.next() {
        let bracketed = token.starts_with(['(', '[']);
        let bare = token.trim_matches(|c: char| !c.is_alphanumeric() && c != '+' && c != '#');
        let word = fold(bare).replace(['.', '-'], "");
        // "FULL HD" reads as one mark.
        if word == "full" && tokens.peek().is_some_and(|t| fold(t) == "hd") {
            tokens.next();
            quality = quality.max(Some(1080));
            continue;
        }
        if let Some(value) = height(&word) {
            quality = quality.max(Some(value));
            continue;
        }
        if variant(&word) || (bracketed && word == "extra") {
            continue;
        }
        if matches!(
            word.as_str(),
            "opcion" | "opc" | "option" | "opt" | "alt" | "server" | "fuente"
        ) && tokens
            .peek()
            .is_some_and(|t| t.chars().any(|c| c.is_ascii_digit()))
        {
            tokens.next();
            continue;
        }
        if bare.is_empty() {
            continue;
        }
        kept.push(token.trim_matches('*'));
        key.extend(word.chars().filter(|c| c.is_alphanumeric() || *c == '+'));
    }
    if key.is_empty() {
        kept = rest.split_whitespace().collect();
        key = fold(rest).split_whitespace().collect();
    }
    Name {
        title: kept.join(" "),
        key: format!("{}:{key}", locale.unwrap_or_default()),
        locale,
        year: None,
        height: quality,
        adult: adult(code, category),
    }
}

/// Describe a movie or series. Editions with the same title and year share the key.
#[must_use]
pub fn title(label: &str, category: &str) -> Name {
    let (code, mut rest) = prefix(label);
    let group = words(category)
        .iter()
        .filter(|w| w.len() > 4 || w.as_str() == "vose")
        .find_map(|w| lookup(LANGUAGES, w));
    // A capitalized code only counts when the group confirms the language.
    if code.is_none()
        && let Some((mark, after)) = label.split_once(": ")
        && (2..=3).contains(&mark.trim().len())
        && group.is_some()
        && lookup(LANGUAGES, &fold(mark)) == group
    {
        rest = after.trim();
    }
    let mut locale = code.and_then(|c| lookup(LANGUAGES, &c.to_ascii_lowercase()));
    let mut year = None;
    let mut quality = None;
    let mut text = String::with_capacity(rest.len());
    let mut remaining = rest;
    // Brackets hold years, languages and formats. Keep the rest: they are part of the title.
    while let Some(open) = remaining.find(['(', '[']) {
        let (before, group) = remaining.split_at(open);
        text.push_str(before);
        let close = if group.starts_with('(') { ')' } else { ']' };
        let Some(end) = group.find(close) else {
            remaining = group;
            break;
        };
        let inner = group[1..end].trim();
        let word = fold(inner);
        if let Some(value) = inner
            .parse::<u16>()
            .ok()
            .filter(|y| (1900..2100).contains(y))
        {
            year = Some(value);
        } else if let Some(value) = height(&word) {
            quality = quality.max(Some(value));
        } else if let Some(value) = lookup(LANGUAGES, &word) {
            locale = Some(value);
        } else if !variant(&word) {
            text.push_str(&group[..=end]);
        }
        remaining = &group[end + 1..];
    }
    text.push_str(remaining);
    let mut kept: Vec<&str> = Vec::new();
    for token in text.split_whitespace() {
        // Only uppercase marks after the first word: "HD" is a format, "Hd" may be a name.
        let value = height(&token.to_ascii_lowercase())
            .filter(|_| !kept.is_empty() && token.chars().any(|c| c.is_ascii_uppercase()));
        match value {
            Some(value) => quality = quality.max(Some(value)),
            None => kept.push(token),
        }
    }
    let name = kept.join(" ");
    let name = name
        .trim_end_matches(|c: char| c == '-' || c == '|' || c.is_whitespace())
        .to_owned();
    let name = if name.is_empty() {
        rest.to_owned()
    } else {
        name
    };
    let locale = locale.or(group);
    Name {
        key: format!(
            "{}:{}",
            words(&name).concat(),
            year.map(|y| y.to_string()).unwrap_or_default()
        ),
        title: name,
        locale,
        year,
        height: quality,
        adult: adult(code, category),
    }
}

/// Drop the series name and numbering from `Show - S01E02 - Title`.
#[must_use]
pub fn episode(label: &str) -> String {
    episode_parts(label).map_or_else(
        || label.trim().to_owned(),
        |(_, _, number, rest)| {
            if rest.is_empty() {
                format!("Episodio {number}")
            } else {
                rest.to_owned()
            }
        },
    )
}

/// Series label, season, episode number and optional episode title in an S01E02 label.
#[must_use]
pub fn episode_parts(label: &str) -> Option<(&str, u32, u32, &str)> {
    let bytes = label.as_bytes();
    let digits = |from: usize| {
        bytes[from..]
            .iter()
            .take_while(|b| b.is_ascii_digit())
            .count()
    };
    for start in 0..bytes.len() {
        let boundary = start == 0 || !bytes[start - 1].is_ascii_alphanumeric();
        if !boundary || !bytes[start].eq_ignore_ascii_case(&b's') {
            continue;
        }
        let season = digits(start + 1);
        let mark = start + 1 + season;
        if season == 0
            || !bytes
                .get(mark)
                .is_some_and(|b| b.eq_ignore_ascii_case(&b'e'))
        {
            continue;
        }
        let number = digits(mark + 1);
        if number == 0 {
            continue;
        }
        let rest = label[mark + 1 + number..]
            .trim_matches(|c: char| c.is_whitespace() || matches!(c, '-' | ':' | '.' | '|' | '–'));
        let series = label[..start].trim_end_matches(|c: char| {
            c.is_whitespace() || matches!(c, '-' | ':' | '.' | '|' | '–')
        });
        return Some((
            series,
            label[start + 1..mark].parse().ok()?,
            label[mark + 1..mark + 1 + number].parse().ok()?,
            rest,
        ));
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleanup_preserves_editions_and_regions() {
        let film = title(
            &clean_label("VOD: ES: Costa (2024) (Edición extendida) [4K WEB-DL H.265]"),
            "",
        );
        assert_eq!(film.title, "Costa (Edición extendida)");
        assert_eq!(film.height, Some(2160));
        assert_eq!(film.year, Some(2024));
        let live = channel(&clean_label("IPTV | ES: La 1 Canarias [1080p H.264]"), "");
        assert_eq!(live.title, "La 1 Canarias");
        assert_eq!(live.locale, Some("ES"));
        assert_eq!(clean_label("It: capítulo 2"), "It: capítulo 2");
    }

    #[test]
    fn groups_the_sources_of_a_channel() {
        let key = |label| channel(label, "ESPAÑA: TDT").key;
        let first = channel("ES: LA 1 FHD", "ESPAÑA: TDT");
        assert_eq!(first.title, "LA 1");
        assert_eq!(first.locale, Some("ES"));
        assert_eq!(first.height, Some(1080));
        for label in [
            "ES: LA 1 HD",
            "ES: La 1",
            "ES: LA1 4K",
            "ES: LA 1 FULL HD",
            "ES: LA 1 HEVC (BACKUP)",
            "ES: LA 1 HD OPCION 2",
        ] {
            assert_eq!(key(label), first.key, "{label}");
        }
        for label in ["ES: LA 2 FHD", "FR: LA 1 FHD", "ES: LA 1+ HD", "ES: LA 11"] {
            assert_ne!(key(label), first.key, "{label}");
        }
        assert_eq!(
            key("ES: LA-LIGA I POR M+ FHD SATELITE"),
            key("ES: LA-LIGA I POR M+ HD FEBRA")
        );
        assert_ne!(key("ES: DAZN FORMULA 1 FHD"), key("ES: DAZN FORMULA 2 FHD"));
    }

    #[test]
    fn takes_the_country_from_the_group_when_the_channel_has_no_prefix() {
        assert_eq!(channel("UFC 1", "ESPAÑA: EVENTOS").locale, Some("ES"));
        assert_eq!(channel("E4 HD", "SKY UK HD").locale, Some("GB"));
        assert_eq!(channel("News", "De todo").locale, None);
        assert_eq!(channel("HD", "").title, "HD");
    }

    #[test]
    fn recognizes_dividers() {
        for label in ["====== TDT ======", "##### CINE #####", "  "] {
            assert!(separator(label), "{label}");
        }
        for label in ["ES: LA 1", "¡¡Hola!!", "24 horas", "(500) días juntos"] {
            assert!(!separator(label), "{label}");
        }
    }

    #[test]
    fn reads_language_year_and_quality_of_a_title() {
        let name = title(
            "ES: La Odisea ( L'Odyssée ) (2026)",
            "CINE ESPAÑA: ESTRENOS (2026)",
        );
        assert_eq!(name.title, "La Odisea ( L'Odyssée )");
        assert_eq!((name.locale, name.year), (Some("es"), Some(2026)));
        let name = title("EN: Blade Runner 2049 4K [LAT] (2017)", "");
        assert_eq!(name.title, "Blade Runner 2049");
        assert_eq!(name.locale, Some("es-mx"));
        assert_eq!((name.year, name.height), (Some(2017), Some(2160)));
        let name = title("It: bienvenidos a Derry", "SERIES ESPAÑA");
        assert_eq!(name.title, "It: bienvenidos a Derry");
        assert_eq!(name.locale, Some("es"));
        assert_eq!(title("Es: Wagner", "CINE ESPAÑA").title, "Wagner");
        assert_eq!(title("Spy/Master", "SERIE ENGLICH").locale, Some("en"));
        assert_eq!(title("XXX: Ejemplo", "VOD").title, "Ejemplo");
        assert!(title("XXX: Ejemplo", "VOD").adult);
        assert!(title("Ejemplo", "VOD ADULTS").adult);
        assert!(!title("Ejemplo", "Cine").adult);
        assert_eq!(title("(2012)", "").title, "(2012)");
    }

    #[test]
    fn normalizes_languages_and_genres() {
        assert_eq!(languages("spa, English / spa"), ["es", "en"]);
        assert_eq!(language("pt-BR"), Some("pt-br"));
        assert_eq!(language("es-ES"), Some("es"));
        assert_eq!(language("und"), None);
        assert_eq!(
            genres("Sci-Fi & Fantasy, Drame"),
            ["ciencia-ficcion", "drama", "fantasia"]
        );
        assert_eq!(
            genres("CINE ESPAÑA: CRIMEN-SUSPENSO"),
            ["crimen", "suspense"]
        );
        assert!(genres("CINE ESPAÑA: ESTRENOS (2025)").is_empty());
    }

    #[test]
    fn shortens_episode_names() {
        assert_eq!(episode("Barrio Esperanza - S01E02 - El mono"), "El mono");
        assert_eq!(episode("Show S1E10"), "Episodio 10");
        assert_eq!(episode("Piloto"), "Piloto");
        assert_eq!(episode("Año 1 · Ñandú"), "Año 1 · Ñandú");
    }
}
