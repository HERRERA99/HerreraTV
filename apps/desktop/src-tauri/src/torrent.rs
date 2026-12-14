// SPDX-License-Identifier: GPL-3.0-or-later
//! One temporary torrent per playback. Only the selected file is served to mpv.
use axum::{
    Router,
    body::Body,
    http::{HeaderMap, Response, StatusCode, header},
    routing::get,
};
use librqbit::{
    AddTorrent, AddTorrentOptions, DhtSessionConfig, ManagedTorrent, Session, SessionOptions,
};
use std::{io::SeekFrom, sync::Arc, time::Duration};
use tokio::{
    io::{AsyncReadExt, AsyncSeekExt},
    net::TcpListener,
};
use tokio_util::{io::ReaderStream, sync::CancellationToken};

type Result<T> = std::result::Result<T, &'static str>;

fn bounds(range: &str, size: u64) -> Option<(u64, u64)> {
    let (a, b) = range.strip_prefix("bytes=")?.split_once('-')?;
    let last = size.checked_sub(1)?;
    let start = if a.is_empty() {
        size.saturating_sub(b.parse().ok()?)
    } else {
        a.parse().ok()?
    };
    let end = if b.is_empty() || a.is_empty() {
        last
    } else {
        last.min(b.parse().ok()?)
    };
    (start <= end).then_some((start, end))
}

async fn serve(
    handle: Arc<ManagedTorrent>,
    index: usize,
    headers: HeaderMap,
    cancel: CancellationToken,
) -> std::result::Result<Response<Body>, StatusCode> {
    let error = StatusCode::SERVICE_UNAVAILABLE;
    let mut stream = handle.stream(index).await.map_err(|_| error)?;
    let size = stream.len();
    let mut response = Response::builder()
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_TYPE, "application/octet-stream");
    let length = if let Some(range) = headers.get(header::RANGE) {
        let Some((start, end)) = range.to_str().ok().and_then(|s| bounds(s, size)) else {
            return response
                .status(416)
                .header(header::CONTENT_RANGE, format!("bytes */{size}"))
                .body(Body::empty())
                .map_err(|_| error);
        };
        stream
            .seek(SeekFrom::Start(start))
            .await
            .map_err(|_| error)?;
        response = response
            .status(206)
            .header(header::CONTENT_RANGE, format!("bytes {start}-{end}/{size}"));
        end - start + 1
    } else {
        size
    };
    let (mut writer, reader) = tokio::io::duplex(256 * 1024);
    tokio::spawn(async move {
        let mut file = stream.take(length);
        tokio::select! {
            _=cancel.cancelled()=>{},
            _=tokio::io::copy(&mut file,&mut writer)=>{}
        }
    });
    response
        .header(header::CONTENT_LENGTH, length)
        .body(Body::from_stream(ReaderStream::new(reader)))
        .map_err(|_| error)
}

async fn start(
    magnet: String,
    file: Option<usize>,
    cancel: CancellationToken,
    discovery: Option<DhtSessionConfig>,
    peers: Option<Vec<std::net::SocketAddr>>,
) -> Result<String> {
    let dir = tempfile::Builder::new()
        .prefix("HerreraTV-")
        .tempdir()
        .map_err(|_| "torrent_disk")?;
    let options = SessionOptions {
        dht: discovery,
        disable_local_service_discovery: true,
        disable_upload: true,
        cancellation_token: Some(cancel.child_token()),
        ..Default::default()
    };
    let session = Session::new_with_opts(dir.path().to_owned(), options)
        .await
        .map_err(|_| "torrent_start")?;
    let handle = session
        .add_torrent(
            AddTorrent::from_url(magnet),
            Some(AddTorrentOptions {
                initial_peers: peers,
                only_files: file.map(|i| vec![i]),
                ..Default::default()
            }),
        )
        .await
        .map_err(|_| "torrent_metadata")?
        .into_handle()
        .ok_or("torrent_metadata")?;
    handle
        .wait_until_initialized()
        .await
        .map_err(|_| "torrent_disk")?;
    let index = handle
        .with_metadata(|meta| {
            let files = &meta.file_infos;
            if let Some(i) = file {
                return files.get(i).map(|_| i);
            }
            files
                .iter()
                .enumerate()
                .max_by_key(|(_, info)| info.len)
                .map(|(i, _)| i)
        })
        .map_err(|_| "torrent_metadata")?
        .ok_or("torrent_file")?;
    session
        .update_only_files(&handle, &[index].into())
        .await
        .map_err(|_| "torrent_file")?;
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|_| "torrent_start")?;
    let addr = listener.local_addr().map_err(|_| "torrent_start")?;
    let mut secret = [0u8; 16];
    ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut secret)
        .map_err(|_| "torrent_start")?;
    let path = format!("/video/{:032x}", u128::from_le_bytes(secret));
    let token = cancel.clone();
    let app = Router::new().route(
        &path,
        get(move |headers: HeaderMap| serve(handle.clone(), index, headers, token.clone())),
    );
    tokio::spawn(async move {
        let _ = axum::serve(listener, app)
            .with_graceful_shutdown(cancel.cancelled_owned())
            .await;
        session.stop().await;
        drop(session);
        drop(dir);
    });
    Ok(format!("http://{addr}{path}"))
}

pub(super) async fn open(
    magnet: String,
    file: Option<usize>,
    cancel: CancellationToken,
) -> Result<String> {
    let discovery = DhtSessionConfig {
        persistence: None,
        ..Default::default()
    };
    let playback = start(magnet, file, cancel.clone(), Some(discovery), None);
    tokio::select! {
        _ = cancel.cancelled() => Err("stopped"),
        result = tokio::time::timeout(Duration::from_secs(65), playback) => {
            result.map_err(|_| "torrent_timeout")?
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn seeks_and_suffixes() {
        assert_eq!(bounds("bytes=10-", 100), Some((10, 99)));
        assert_eq!(bounds("bytes=0-0", 100), Some((0, 0)));
        assert_eq!(bounds("bytes=-12", 100), Some((88, 99)));
        assert_eq!(bounds("bytes=100-", 100), None);
    }

    #[tokio::test(flavor = "multi_thread", worker_threads = 2)]
    #[allow(clippy::unwrap_used)]
    async fn local_peer_resolves_magnet_and_serves_requested_bytes() {
        let dir = tempfile::tempdir().unwrap();
        let data = b"0123456789";
        std::fs::write(dir.path().join("clip.mp4"), data).unwrap();
        let mut bytes =
            b"d4:infod6:lengthi10e4:name8:clip.mp412:piece lengthi16384e6:pieces20:".to_vec();
        bytes.extend_from_slice(
            ring::digest::digest(&ring::digest::SHA1_FOR_LEGACY_USE_ONLY, data).as_ref(),
        );
        bytes.extend_from_slice(b"ee");
        let session = Session::new_with_opts(
            dir.path().to_owned(),
            SessionOptions {
                dht: None,
                listen: Some(librqbit::ListenerOptions {
                    listen_addr: "127.0.0.1:0".parse().unwrap(),
                    enable_upnp_port_forwarding: false,
                    ..Default::default()
                }),
                disable_local_service_discovery: true,
                ..Default::default()
            },
        )
        .await
        .unwrap();
        let handle = session
            .add_torrent(
                AddTorrent::from_bytes(bytes),
                Some(AddTorrentOptions {
                    overwrite: true,
                    disable_trackers: true,
                    ..Default::default()
                }),
            )
            .await
            .unwrap()
            .into_handle()
            .unwrap();
        handle.wait_until_initialized().await.unwrap();
        let peer = session.listen_addr().unwrap();
        let token = CancellationToken::new();
        let magnet = format!("magnet:?xt=urn:btih:{}", handle.info_hash().as_string());
        tokio::time::timeout(Duration::from_secs(15),async{
            use tokio::io::AsyncWriteExt;
            let url=start(magnet,Some(0),token.clone(),None,Some(vec![peer])).await.unwrap();
            let url=url::Url::parse(&url).unwrap();
            let mut socket=tokio::net::TcpStream::connect(("127.0.0.1",url.port().unwrap())).await.unwrap();
            let request=format!("GET {} HTTP/1.1\r\nHost: localhost\r\nRange: bytes=3-6\r\nConnection: close\r\n\r\n",url.path());
            socket.write_all(request.as_bytes()).await.unwrap();
            let mut response=String::new();
            socket.read_to_string(&mut response).await.unwrap();
            assert!(response.starts_with("HTTP/1.1 206"));
            assert!(response.contains("bytes 3-6/10"));
            assert!(response.ends_with("3456"));
        }).await.unwrap();
        token.cancel();
        session.stop().await;
    }
}
