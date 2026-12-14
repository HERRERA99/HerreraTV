// SPDX-License-Identifier: GPL-3.0-or-later
//! Tells whether a playback link answers with media, without playing it.
use super::{Agent, Duration, Read, Result, http_url, redact};
use serde::Serialize;
use std::time::Instant;

/// Answer of a working link.
#[derive(Debug, Serialize)]
pub struct Reach {
    /// Milliseconds until the first bytes arrived.
    pub delay: u32,
    /// Size of the file in bytes, when the server reports it.
    pub size: Option<u64>,
}

/// Request the start of a file as the player does and close the connection at once. Uses one
/// provider connection for a moment. Call on a worker thread.
pub fn reach(raw: &str) -> Result<Reach> {
    let url = http_url(raw, None).ok_or("invalid_source")?;
    let agent: Agent = Agent::config_builder()
        .user_agent(concat!("HerreraTV/", env!("CARGO_PKG_VERSION")))
        .max_redirects(5)
        .timeout_connect(Some(Duration::from_secs(5)))
        .timeout_global(Some(Duration::from_secs(9)))
        .build()
        .into();
    let started = Instant::now();
    let response = agent
        .get(url.as_str())
        .header("Range", "bytes=0-")
        .header("Accept-Encoding", "identity")
        .call()
        .map_err(|error| match error {
            ureq::Error::StatusCode(404 | 410) => "gone",
            other => redact(other),
        })?;
    let header = |name: &str| {
        response
            .headers()
            .get(name)
            .and_then(|v| v.to_str().ok())
            .unwrap_or_default()
            .to_ascii_lowercase()
    };
    let kind = header("content-type");
    let size = if response.status() == 206 {
        header("content-range")
            .rsplit('/')
            .next()
            .and_then(|n| n.parse().ok())
    } else {
        header("content-length").parse().ok()
    };
    let mut head = Vec::new();
    response
        .into_body()
        .into_reader()
        .take(512)
        .read_to_end(&mut head)
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::TimedOut => "timeout",
            _ => "network",
        })?;
    let delay = u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX);
    let start = head.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&head);
    let start = start.trim_ascii_start();
    // Expired links often redirect to a web page or an error message with status 200.
    let page = kind.starts_with("text/html")
        || kind.starts_with("application/json")
        || matches!(start.first(), None | Some(b'<' | b'{'));
    let playlist = start.starts_with(b"#EXTM3U");
    if page && !playlist && !kind.contains("dash") {
        return Err("not_video");
    }
    Ok(Reach {
        delay,
        size: size.filter(|_| !playlist),
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use std::{
        io::{BufRead, BufReader, Write},
        net::TcpListener,
        thread,
    };

    /// Answers one request and keeps the connection open, as a server sending a film does.
    fn server(head: &'static str, body: &'static [u8]) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut lines = BufReader::new(stream.try_clone().unwrap()).lines();
            while lines.next().is_some_and(|l| !l.unwrap().is_empty()) {}
            write!(stream, "HTTP/1.1 {head}\r\n\r\n").unwrap();
            stream.write_all(body).unwrap();
            let _ = lines.next();
        });
        format!("http://{address}/movie/user/pass/1.mp4")
    }

    #[test]
    fn reads_the_start_of_a_film_without_downloading_it() {
        let found = reach(&server(
            "206 Partial Content\r\nContent-Type: video/mp4\r\nContent-Length: 4000000000\r\nContent-Range: bytes 0-3999999999/4000000000",
            &[7; 2048],
        ))
        .unwrap();
        assert_eq!(found.size, Some(4_000_000_000));
        assert!(found.delay < 5000);
    }

    #[test]
    fn tells_pages_and_missing_files_from_media() {
        let check = |head, body| reach(&server(head, body)).map(|r| r.size);
        assert_eq!(
            check(
                "200 OK\r\nContent-Type: text/html\r\nContent-Length: 13",
                b"<html></html>"
            ),
            Err("not_video")
        );
        assert_eq!(
            check("200 OK\r\nContent-Length: 13", b"{\"error\":\"x\"}"),
            Err("not_video")
        );
        assert_eq!(check("200 OK\r\nContent-Length: 0", b""), Err("not_video"));
        assert_eq!(
            check("404 Not Found\r\nContent-Length: 0", b""),
            Err("gone")
        );
        assert_eq!(
            check("403 Forbidden\r\nContent-Length: 0", b""),
            Err("unauthorized")
        );
        assert_eq!(
            check(
                "200 OK\r\nContent-Type: text/html\r\nContent-Length: 8",
                b"#EXTM3U\n"
            ),
            Ok(None)
        );
        assert!(reach("C:\\film.mp4").is_err());
    }
}
