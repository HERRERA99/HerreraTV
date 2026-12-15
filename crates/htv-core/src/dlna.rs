// SPDX-License-Identifier: GPL-3.0-or-later
//! Text of the media server that lets a TV pull the screen of this computer (DLNA/UPnP
//! MediaServer with a ContentDirectory). The TV finds it with SSDP, reads the descriptions,
//! browses one folder and opens the stream itself, which suits TVs that accept "pushed"
//! videos without playing them. This module only writes and reads the messages; the desktop
//! application owns the sockets.

use quick_xml::{Reader, events::Event};
use std::fmt::Write as _;

/// SSDP multicast group and port.
pub const SSDP_GROUP: [u8; 4] = [239, 255, 255, 250];
/// SSDP port.
pub const SSDP_PORT: u16 = 1900;
/// How long a TV may remember the server without hearing from it again, in seconds.
pub const MAX_AGE: u32 = 1800;

/// Device type announced on the network.
pub const DEVICE: &str = "urn:schemas-upnp-org:device:MediaServer:1";
/// Service that lists the contents.
pub const DIRECTORY: &str = "urn:schemas-upnp-org:service:ContentDirectory:1";
/// Service that tells which formats the server sends.
pub const CONNECTIONS: &str = "urn:schemas-upnp-org:service:ConnectionManager:1";

/// Paths served by the desktop application.
pub mod paths {
    /// Device description.
    pub const DEVICE: &str = "/dlna/device.xml";
    /// ContentDirectory description.
    pub const DIRECTORY: &str = "/dlna/directory.xml";
    /// ContentDirectory actions.
    pub const DIRECTORY_CONTROL: &str = "/dlna/directory/control";
    /// ContentDirectory events.
    pub const DIRECTORY_EVENTS: &str = "/dlna/directory/events";
    /// ConnectionManager description.
    pub const CONNECTIONS: &str = "/dlna/connections.xml";
    /// ConnectionManager actions.
    pub const CONNECTIONS_CONTROL: &str = "/dlna/connections/control";
    /// ConnectionManager events.
    pub const CONNECTIONS_EVENTS: &str = "/dlna/connections/events";
    /// Icon shown by the TV next to the server name.
    pub const ICON: &str = "/dlna/icon.png";
    /// The live picture of the screen.
    pub const SCREEN: &str = "/screen.ts";
}

/// MIME type of the stream: an MPEG transport stream, as DLNA names it.
pub const MIME: &str = "video/mpeg";

/// DLNA description of the stream, also sent in the `contentFeatures.dlna.org` header.
///
/// H.264 Main/High with AAC in 188-byte MPEG-TS packets, the profile that TVs play most
/// reliably. `OP=00`: a live picture cannot seek. `CI=0`: it is not transcoded from a file.
/// `FLAGS`: streaming transfer, background and stalled connections allowed, DLNA 1.5.
pub const FEATURES: &str = "DLNA.ORG_PN=AVC_TS_MP_HD_AAC_MULT5_ISO;DLNA.ORG_OP=00;DLNA.ORG_CI=0;\
                            DLNA.ORG_FLAGS=01700000000000000000000000000000";

/// The `protocolInfo` of the stream.
pub fn protocol() -> String {
    format!("http-get:*:{MIME}:{FEATURES}")
}

/// Formats the server can send, for `GetProtocolInfo`.
pub fn sources() -> String {
    [
        protocol(),
        format!("http-get:*:video/mp2t:{FEATURES}"),
        "http-get:*:video/mpeg:*".to_owned(),
    ]
    .join(",")
}

/// Escape text for XML content and attributes.
pub fn escape(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&apos;"),
            // Control characters are not allowed in XML 1.0.
            c if c.is_control() && !matches!(c, '\t' | '\n' | '\r') => {}
            c => out.push(c),
        }
    }
    out
}

/// What the server offers: one live video in the root folder.
#[derive(Clone, Debug, PartialEq)]
pub struct Screen {
    /// Shown on the TV.
    pub title: String,
    /// Absolute address of the stream.
    pub url: String,
    /// Width and height of the picture.
    pub size: (u32, u32),
}

/// Identifier of the root folder.
pub const ROOT: &str = "0";
/// Identifier of the screen inside it.
pub const SCREEN_ID: &str = "screen";

/// Device description. `uuid` is the bare identifier, without `uuid:`.
pub fn description(uuid: &str, name: &str, version: &str) -> String {
    let name = escape(name);
    format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<root xmlns="urn:schemas-upnp-org:device-1-0" xmlns:dlna="urn:schemas-dlna-org:device-1-0">
<specVersion><major>1</major><minor>0</minor></specVersion>
<device>
<deviceType>{DEVICE}</deviceType>
<dlna:X_DLNADOC>DMS-1.50</dlna:X_DLNADOC>
<friendlyName>{name}</friendlyName>
<manufacturer>HerreraTV</manufacturer>
<manufacturerURL>https://github.com/HERRERA99/HerreraTV</manufacturerURL>
<modelDescription>Pantalla de HerreraTV para la TV</modelDescription>
<modelName>HerreraTV</modelName>
<modelNumber>{version}</modelNumber>
<UDN>uuid:{uuid}</UDN>
<iconList><icon><mimetype>image/png</mimetype><width>128</width><height>128</height><depth>32</depth><url>{icon}</url></icon></iconList>
<serviceList>
<service><serviceType>{DIRECTORY}</serviceType><serviceId>urn:upnp-org:serviceId:ContentDirectory</serviceId><SCPDURL>{directory}</SCPDURL><controlURL>{directory_control}</controlURL><eventSubURL>{directory_events}</eventSubURL></service>
<service><serviceType>{CONNECTIONS}</serviceType><serviceId>urn:upnp-org:serviceId:ConnectionManager</serviceId><SCPDURL>{connections}</SCPDURL><controlURL>{connections_control}</controlURL><eventSubURL>{connections_events}</eventSubURL></service>
</serviceList>
</device>
</root>
"#,
        icon = paths::ICON,
        directory = paths::DIRECTORY,
        directory_control = paths::DIRECTORY_CONTROL,
        directory_events = paths::DIRECTORY_EVENTS,
        connections = paths::CONNECTIONS,
        connections_control = paths::CONNECTIONS_CONTROL,
        connections_events = paths::CONNECTIONS_EVENTS,
    )
}

/// Argument name, whether it is an input, and its state variable.
type Argument<'a> = (&'a str, bool, &'a str);

fn scpd(actions: &[(&str, &[Argument<'_>])], variables: &[(&str, &str, bool)]) -> String {
    let mut out = String::from(
        r#"<?xml version="1.0" encoding="utf-8"?>
<scpd xmlns="urn:schemas-upnp-org:service-1-0"><specVersion><major>1</major><minor>0</minor></specVersion><actionList>"#,
    );
    for (name, arguments) in actions {
        let _ = write!(out, "<action><name>{name}</name><argumentList>");
        for (argument, input, variable) in *arguments {
            let direction = if *input { "in" } else { "out" };
            let _ = write!(
                out,
                "<argument><name>{argument}</name><direction>{direction}</direction>\
                 <relatedStateVariable>{variable}</relatedStateVariable></argument>"
            );
        }
        out.push_str("</argumentList></action>");
    }
    out.push_str("</actionList><serviceStateTable>");
    for (name, kind, events) in variables {
        let events = if *events { "yes" } else { "no" };
        let _ = write!(
            out,
            "<stateVariable sendEvents=\"{events}\"><name>{name}</name><dataType>{kind}</dataType></stateVariable>"
        );
    }
    out.push_str("</serviceStateTable></scpd>\n");
    out
}

/// ContentDirectory description.
pub fn directory_scpd() -> String {
    scpd(
        &[
            (
                "Browse",
                &[
                    ("ObjectID", true, "A_ARG_TYPE_ObjectID"),
                    ("BrowseFlag", true, "A_ARG_TYPE_BrowseFlag"),
                    ("Filter", true, "A_ARG_TYPE_Filter"),
                    ("StartingIndex", true, "A_ARG_TYPE_Index"),
                    ("RequestedCount", true, "A_ARG_TYPE_Count"),
                    ("SortCriteria", true, "A_ARG_TYPE_SortCriteria"),
                    ("Result", false, "A_ARG_TYPE_Result"),
                    ("NumberReturned", false, "A_ARG_TYPE_Count"),
                    ("TotalMatches", false, "A_ARG_TYPE_Count"),
                    ("UpdateID", false, "A_ARG_TYPE_UpdateID"),
                ],
            ),
            (
                "GetSearchCapabilities",
                &[("SearchCaps", false, "SearchCapabilities")],
            ),
            (
                "GetSortCapabilities",
                &[("SortCaps", false, "SortCapabilities")],
            ),
            ("GetSystemUpdateID", &[("Id", false, "SystemUpdateID")]),
        ],
        &[
            ("A_ARG_TYPE_ObjectID", "string", false),
            ("A_ARG_TYPE_BrowseFlag", "string", false),
            ("A_ARG_TYPE_Filter", "string", false),
            ("A_ARG_TYPE_Index", "ui4", false),
            ("A_ARG_TYPE_Count", "ui4", false),
            ("A_ARG_TYPE_SortCriteria", "string", false),
            ("A_ARG_TYPE_Result", "string", false),
            ("A_ARG_TYPE_UpdateID", "ui4", false),
            ("SearchCapabilities", "string", false),
            ("SortCapabilities", "string", false),
            ("SystemUpdateID", "ui4", true),
        ],
    )
}

/// ConnectionManager description.
pub fn connections_scpd() -> String {
    scpd(
        &[
            (
                "GetProtocolInfo",
                &[
                    ("Source", false, "SourceProtocolInfo"),
                    ("Sink", false, "SinkProtocolInfo"),
                ],
            ),
            (
                "GetCurrentConnectionIDs",
                &[("ConnectionIDs", false, "CurrentConnectionIDs")],
            ),
            (
                "GetCurrentConnectionInfo",
                &[
                    ("ConnectionID", true, "A_ARG_TYPE_ConnectionID"),
                    ("RcsID", false, "A_ARG_TYPE_RcsID"),
                    ("AVTransportID", false, "A_ARG_TYPE_AVTransportID"),
                    ("ProtocolInfo", false, "A_ARG_TYPE_ProtocolInfo"),
                    (
                        "PeerConnectionManager",
                        false,
                        "A_ARG_TYPE_ConnectionManager",
                    ),
                    ("PeerConnectionID", false, "A_ARG_TYPE_ConnectionID"),
                    ("Direction", false, "A_ARG_TYPE_Direction"),
                    ("Status", false, "A_ARG_TYPE_ConnectionStatus"),
                ],
            ),
        ],
        &[
            ("SourceProtocolInfo", "string", true),
            ("SinkProtocolInfo", "string", true),
            ("CurrentConnectionIDs", "string", true),
            ("A_ARG_TYPE_ConnectionID", "i4", false),
            ("A_ARG_TYPE_RcsID", "i4", false),
            ("A_ARG_TYPE_AVTransportID", "i4", false),
            ("A_ARG_TYPE_ProtocolInfo", "string", false),
            ("A_ARG_TYPE_ConnectionManager", "string", false),
            ("A_ARG_TYPE_Direction", "string", false),
            ("A_ARG_TYPE_ConnectionStatus", "string", false),
        ],
    )
}

/// A SOAP request from the TV.
#[derive(Clone, Debug, PartialEq)]
pub enum Action {
    /// List a folder (`children`) or describe one object.
    Browse {
        /// Object asked for.
        object: String,
        /// `BrowseDirectChildren` rather than `BrowseMetadata`.
        children: bool,
        /// First child to return.
        start: u32,
        /// Children to return, 0 for all.
        count: u32,
    },
    /// `GetSystemUpdateID`.
    UpdateId,
    /// `GetSortCapabilities`.
    SortCapabilities,
    /// `GetSearchCapabilities`.
    SearchCapabilities,
    /// `GetProtocolInfo`.
    ProtocolInfo,
    /// `GetCurrentConnectionIDs`.
    ConnectionIds,
    /// `GetCurrentConnectionInfo`.
    ConnectionInfo,
}

/// Value of the first element named `name` in any namespace.
fn field(body: &str, name: &str) -> Option<String> {
    let mut reader = Reader::from_str(body);
    let mut inside = false;
    let mut text = String::new();
    loop {
        match reader.read_event().ok()? {
            Event::Start(tag) if tag.local_name().as_ref() == name => inside = true,
            Event::Empty(tag) if tag.local_name().as_ref() == name => return Some(String::new()),
            Event::Text(part) if inside => text.push_str(&part),
            Event::CData(part) if inside => text.push_str(&part),
            Event::GeneralRef(part) if inside => {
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
            Event::End(tag) if inside && tag.local_name().as_ref() == name => return Some(text),
            Event::Eof => return None,
            _ => {}
        }
    }
}

/// Read a request from its `SOAPACTION` header and body. `None` for anything else.
pub fn action(header: &str, body: &str) -> Option<Action> {
    // `"urn:schemas-upnp-org:service:ContentDirectory:1#Browse"`, quotes optional.
    let name = header.trim().trim_matches('"').rsplit('#').next()?;
    let number = |n: &str| {
        field(body, n)
            .and_then(|v| v.trim().parse().ok())
            .unwrap_or(0)
    };
    Some(match name {
        "Browse" => Action::Browse {
            object: field(body, "ObjectID")?.trim().to_owned(),
            children: match field(body, "BrowseFlag")?.trim() {
                "BrowseDirectChildren" => true,
                "BrowseMetadata" => false,
                _ => return None,
            },
            start: number("StartingIndex"),
            count: number("RequestedCount"),
        },
        "GetSystemUpdateID" => Action::UpdateId,
        "GetSortCapabilities" => Action::SortCapabilities,
        "GetSearchCapabilities" => Action::SearchCapabilities,
        "GetProtocolInfo" => Action::ProtocolInfo,
        "GetCurrentConnectionIDs" => Action::ConnectionIds,
        "GetCurrentConnectionInfo" => Action::ConnectionInfo,
        _ => return None,
    })
}

const DIDL_OPEN: &str = r#"<DIDL-Lite xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:dlna="urn:schemas-dlna-org:metadata-1-0/">"#;

fn root_container(children: usize) -> String {
    format!(
        r#"<container id="{ROOT}" parentID="-1" restricted="1" searchable="0" childCount="{children}"><dc:title>HerreraTV</dc:title><upnp:class>object.container.storageFolder</upnp:class></container>"#
    )
}

fn screen_item(screen: &Screen) -> String {
    let (width, height) = screen.size;
    format!(
        r#"<item id="{SCREEN_ID}" parentID="{ROOT}" restricted="1"><dc:title>{title}</dc:title><upnp:class>object.item.videoItem</upnp:class><res protocolInfo="{protocol}" resolution="{width}x{height}">{url}</res></item>"#,
        title = escape(&screen.title),
        protocol = escape(&protocol()),
        url = escape(&screen.url),
    )
}

/// A refused action: `401` unknown action, `402` bad arguments, `701` no such object.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Fault(pub u16);

fn envelope(service: &str, action: &str, arguments: &[(&str, String)]) -> String {
    let mut out = format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:{action}Response xmlns:u="{service}">"#
    );
    for (name, value) in arguments {
        let _ = write!(out, "<{name}>{}</{name}>", escape(value));
    }
    let _ = writeln!(out, "</u:{action}Response></s:Body></s:Envelope>");
    out
}

/// SOAP body of a refused action.
pub fn fault(Fault(code): Fault) -> String {
    let text = match code {
        401 => "Invalid Action",
        402 => "Invalid Args",
        701 => "No such object",
        _ => "Action Failed",
    };
    format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><s:Fault><faultcode>s:Client</faultcode><faultstring>UPnPError</faultstring><detail><UPnPError xmlns="urn:schemas-upnp-org:control-1-0"><errorCode>{code}</errorCode><errorDescription>{text}</errorDescription></UPnPError></detail></s:Fault></s:Body></s:Envelope>
"#
    )
}

/// Answer an action about the contents. `update` changes when the offer changes.
pub fn answer(action: &Action, screen: &Screen, update: u32) -> Result<String, Fault> {
    Ok(match action {
        Action::Browse {
            object,
            children,
            start,
            count,
        } => {
            let (inner, returned, total) = match (object.as_str(), children) {
                (ROOT, false) => (root_container(1), 1, 1),
                (ROOT, true) => {
                    let shown = *start == 0 && (*count == 0 || *count >= 1);
                    let inner = if shown {
                        screen_item(screen)
                    } else {
                        String::new()
                    };
                    (inner, u32::from(shown), 1)
                }
                (SCREEN_ID, false) => (screen_item(screen), 1, 1),
                (SCREEN_ID, true) => (String::new(), 0, 0),
                _ => return Err(Fault(701)),
            };
            let result = format!("{DIDL_OPEN}{inner}</DIDL-Lite>");
            envelope(
                DIRECTORY,
                "Browse",
                &[
                    ("Result", result),
                    ("NumberReturned", returned.to_string()),
                    ("TotalMatches", total.to_string()),
                    ("UpdateID", update.to_string()),
                ],
            )
        }
        Action::UpdateId => envelope(
            DIRECTORY,
            "GetSystemUpdateID",
            &[("Id", update.to_string())],
        ),
        Action::SortCapabilities => envelope(
            DIRECTORY,
            "GetSortCapabilities",
            &[("SortCaps", String::new())],
        ),
        Action::SearchCapabilities => envelope(
            DIRECTORY,
            "GetSearchCapabilities",
            &[("SearchCaps", String::new())],
        ),
        Action::ProtocolInfo => envelope(
            CONNECTIONS,
            "GetProtocolInfo",
            &[("Source", sources()), ("Sink", String::new())],
        ),
        Action::ConnectionIds => envelope(
            CONNECTIONS,
            "GetCurrentConnectionIDs",
            &[("ConnectionIDs", "0".into())],
        ),
        Action::ConnectionInfo => envelope(
            CONNECTIONS,
            "GetCurrentConnectionInfo",
            &[
                ("RcsID", "-1".into()),
                ("AVTransportID", "-1".into()),
                ("ProtocolInfo", String::new()),
                ("PeerConnectionManager", String::new()),
                ("PeerConnectionID", "-1".into()),
                ("Direction", "Output".into()),
                ("Status", "OK".into()),
            ],
        ),
    })
}

/// Notification types and unique service names the server announces.
pub fn announcements(uuid: &str) -> Vec<(String, String)> {
    let udn = format!("uuid:{uuid}");
    let mut list = vec![
        (
            "upnp:rootdevice".to_owned(),
            format!("{udn}::upnp:rootdevice"),
        ),
        (udn.clone(), udn.clone()),
    ];
    for kind in [DEVICE, DIRECTORY, CONNECTIONS] {
        list.push((kind.to_owned(), format!("{udn}::{kind}")));
    }
    list
}

/// A discovery request: what it looks for and how long it may wait, in seconds.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Search {
    /// Search target (`ST`).
    pub target: String,
    /// Longest wait before answering (`MX`).
    pub wait: u8,
}

/// Read an `M-SEARCH` datagram. Announcements of other devices give `None`.
pub fn search(datagram: &[u8]) -> Option<Search> {
    let text = std::str::from_utf8(datagram).ok()?;
    let mut lines = text.split("\r\n").flat_map(|l| l.split('\n'));
    let first = lines.next()?.trim();
    if !first.eq_ignore_ascii_case("M-SEARCH * HTTP/1.1") {
        return None;
    }
    let (mut target, mut wait, mut discover) = (None, 1, false);
    for line in lines {
        let Some((name, value)) = line.split_once(':') else {
            continue;
        };
        let value = value.trim();
        match name.trim().to_ascii_uppercase().as_str() {
            "ST" => target = Some(value.to_owned()),
            "MX" => wait = value.parse::<u8>().unwrap_or(1).clamp(1, 5),
            "MAN" => discover = value.trim_matches('"') == "ssdp:discover",
            _ => {}
        }
    }
    discover.then_some(())?;
    Some(Search {
        target: target?,
        wait,
    })
}

/// The announcements that answer a search.
pub fn matches(target: &str, uuid: &str) -> Vec<(String, String)> {
    announcements(uuid)
        .into_iter()
        .filter(|(kind, _)| target == "ssdp:all" || target == kind)
        .collect()
}

/// Unicast answer to a search.
pub fn response(target: &str, usn: &str, location: &str, server: &str) -> String {
    format!(
        "HTTP/1.1 200 OK\r\nCACHE-CONTROL: max-age={MAX_AGE}\r\nEXT:\r\nLOCATION: {location}\r\n\
         SERVER: {server}\r\nST: {target}\r\nUSN: {usn}\r\nContent-Length: 0\r\n\r\n"
    )
}

/// Multicast announcement that the server arrived (`alive`) or leaves.
pub fn notify(kind: &str, usn: &str, location: &str, server: &str, alive: bool) -> String {
    let [a, b, c, d] = SSDP_GROUP;
    if alive {
        format!(
            "NOTIFY * HTTP/1.1\r\nHOST: {a}.{b}.{c}.{d}:{SSDP_PORT}\r\nCACHE-CONTROL: max-age={MAX_AGE}\r\n\
             LOCATION: {location}\r\nNT: {kind}\r\nNTS: ssdp:alive\r\nSERVER: {server}\r\nUSN: {usn}\r\n\r\n"
        )
    } else {
        format!(
            "NOTIFY * HTTP/1.1\r\nHOST: {a}.{b}.{c}.{d}:{SSDP_PORT}\r\nNT: {kind}\r\nNTS: ssdp:byebye\r\nUSN: {usn}\r\n\r\n"
        )
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    const UUID: &str = "4d696e69-444c-164e-9d41-001122334455";

    fn screen() -> Screen {
        Screen {
            title: "Pantalla de HerreraTV".into(),
            url: "http://192.168.1.20:8791/screen.ts?q=a&b".into(),
            size: (1920, 1080),
        }
    }

    fn browse(object: &str, flag: &str) -> String {
        format!(
            r#"<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:Browse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><ObjectID>{object}</ObjectID><BrowseFlag>{flag}</BrowseFlag><Filter>*</Filter><StartingIndex>0</StartingIndex><RequestedCount>50</RequestedCount><SortCriteria></SortCriteria></u:Browse></s:Body></s:Envelope>"#
        )
    }

    #[test]
    fn describes_a_media_server() {
        let text = description(UUID, "HerreraTV (Salón & PC)", "0.3.0");
        assert!(text.contains(&format!("<UDN>uuid:{UUID}</UDN>")));
        assert!(text.contains("<friendlyName>HerreraTV (Salón &amp; PC)</friendlyName>"));
        assert!(text.contains(DEVICE) && text.contains(DIRECTORY) && text.contains(CONNECTIONS));
        assert!(text.contains("DMS-1.50"));
        for document in [text, directory_scpd(), connections_scpd()] {
            let mut reader = Reader::from_str(&document);
            loop {
                if matches!(reader.read_event().unwrap(), Event::Eof) {
                    break;
                }
            }
        }
        assert!(directory_scpd().contains("<name>Browse</name>"));
        assert!(connections_scpd().contains("<name>GetProtocolInfo</name>"));
    }

    #[test]
    fn reads_requests() {
        let header = "\"urn:schemas-upnp-org:service:ContentDirectory:1#Browse\"";
        assert_eq!(
            action(header, &browse("0", "BrowseDirectChildren")),
            Some(Action::Browse {
                object: "0".into(),
                children: true,
                start: 0,
                count: 50
            })
        );
        assert_eq!(
            action(header, &browse("screen", "BrowseMetadata")),
            Some(Action::Browse {
                object: "screen".into(),
                children: false,
                start: 0,
                count: 50
            })
        );
        assert_eq!(action(header, &browse("0", "Everything")), None);
        assert_eq!(action(header, "<not xml"), None);
        assert_eq!(
            action(
                "urn:schemas-upnp-org:service:ConnectionManager:1#GetProtocolInfo",
                ""
            ),
            Some(Action::ProtocolInfo)
        );
        assert_eq!(action("x#Delete", ""), None);
    }

    #[test]
    fn lists_the_screen() {
        let request = |object: &str, children| Action::Browse {
            object: object.into(),
            children,
            start: 0,
            count: 0,
        };
        let listing = answer(&request(ROOT, true), &screen(), 3).unwrap();
        // The listing travels escaped inside the envelope.
        let result = field(&listing, "Result").unwrap();
        assert!(result.starts_with("<DIDL-Lite"));
        assert!(result.contains("<dc:title>Pantalla de HerreraTV</dc:title>"));
        assert!(result.contains("object.item.videoItem"));
        assert!(result.contains(&escape(&protocol())));
        assert!(result.contains(">http://192.168.1.20:8791/screen.ts?q=a&amp;b</res>"));
        assert_eq!(field(&listing, "NumberReturned").as_deref(), Some("1"));
        assert_eq!(field(&listing, "UpdateID").as_deref(), Some("3"));

        let root = field(
            &answer(&request(ROOT, false), &screen(), 3).unwrap(),
            "Result",
        )
        .unwrap();
        assert!(root.contains(r#"<container id="0" parentID="-1""#));
        let item = answer(&request(SCREEN_ID, false), &screen(), 3).unwrap();
        assert!(
            field(&item, "Result")
                .unwrap()
                .contains(r#"<item id="screen""#)
        );
        let past = Action::Browse {
            object: ROOT.into(),
            children: true,
            start: 1,
            count: 10,
        };
        assert_eq!(
            field(&answer(&past, &screen(), 3).unwrap(), "NumberReturned").as_deref(),
            Some("0")
        );
        assert_eq!(
            answer(&request("other", false), &screen(), 3),
            Err(Fault(701))
        );
        assert!(fault(Fault(701)).contains("<errorCode>701</errorCode>"));
        let info = answer(&Action::ProtocolInfo, &screen(), 3).unwrap();
        assert!(
            field(&info, "Source")
                .unwrap()
                .contains("AVC_TS_MP_HD_AAC_MULT5_ISO")
        );
    }

    #[test]
    fn answers_searches() {
        let datagram = b"M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 9\r\nST: urn:schemas-upnp-org:device:MediaServer:1\r\n\r\n";
        let found = search(datagram).unwrap();
        assert_eq!(found.target, DEVICE);
        assert_eq!(found.wait, 5);
        assert_eq!(
            search(b"NOTIFY * HTTP/1.1\r\nNT: upnp:rootdevice\r\n\r\n"),
            None
        );
        assert_eq!(search(b"M-SEARCH * HTTP/1.1\r\nST: ssdp:all\r\n\r\n"), None);

        assert_eq!(matches("ssdp:all", UUID).len(), 5);
        assert_eq!(
            matches(DEVICE, UUID),
            [(DEVICE.to_owned(), format!("uuid:{UUID}::{DEVICE}"))]
        );
        assert_eq!(matches(&format!("uuid:{UUID}"), UUID).len(), 1);
        assert!(matches("urn:schemas-upnp-org:device:MediaRenderer:1", UUID).is_empty());

        let text = response(
            DEVICE,
            "usn",
            "http://192.168.1.20:8791/dlna/device.xml",
            "S",
        );
        assert!(text.starts_with("HTTP/1.1 200 OK\r\n") && text.ends_with("\r\n\r\n"));
        assert!(text.contains("\r\nLOCATION: http://192.168.1.20:8791/dlna/device.xml\r\n"));
        let alive = notify(DEVICE, "usn", "http://x/", "S", true);
        assert!(alive.contains("NTS: ssdp:alive") && alive.contains("LOCATION: http://x/"));
        assert!(notify(DEVICE, "usn", "http://x/", "S", false).contains("NTS: ssdp:byebye"));
    }

    #[test]
    fn escapes_text() {
        assert_eq!(escape("a<b>&\"c'\u{1}"), "a&lt;b&gt;&amp;&quot;c&apos;");
    }
}
