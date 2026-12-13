// SPDX-License-Identifier: GPL-3.0-or-later
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../vendor/mpv/', import.meta.url));
execFileSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-y',
    '-i',
    'clip.mp4',
    '-c',
    'copy',
    '-f',
    'hls',
    '-hls_time',
    '1',
    '-hls_list_size',
    '0',
    'fixture.m3u8',
  ],
  { cwd },
);
const segments = Array.from({ length: 30 }, (_, i) => readFileSync(cwd + 'fixture' + i + '.ts'));
const origin = 'http://127.0.0.1:18421';
const clip = readFileSync(cwd + 'clip.mp4');
const tracks = readFileSync(cwd + 'tracks.mkv');
const m3u = [
  '#EXTM3U',
  '#EXTINF:-1 tvg-id="live-1" group-title="Directo",Canal de prueba',
  origin + '/live.m3u8',
  '#EXTINF:-1 group-title="Películas",Cortometraje de prueba',
  origin + '/movie/demo/demo/1.mp4',
  '',
].join('\n');
writeFileSync(cwd + 'demo.m3u', m3u);

// Local account at 127.0.0.1:18421. Never use real credentials here.
function xtream(query) {
  if (query.get('username') !== 'demo' || query.get('password') !== 'demo') {
    return { user_info: { auth: 0 } };
  }
  switch (query.get('action')) {
    case null:
      return { user_info: { auth: 1, status: 'Active', allowed_output_formats: ['m3u8'] } };
    case 'get_live_categories':
      return [
        { category_id: '1', category_name: 'Generalistas' },
        { category_id: '2', category_name: 'Deportes' },
      ];
    case 'get_live_streams':
      return ['Canal de prueba', 'Canal 24 horas', 'Estadio'].map((name, i) => ({
        name,
        stream_id: i + 1,
        category_id: i < 2 ? '1' : '2',
      }));
    case 'get_vod_categories':
      return [{ category_id: '3', category_name: 'Cortometrajes' }];
    case 'get_vod_streams':
      return [
        {
          stream_id: 1,
          category_id: '3',
          name: 'Cortometraje de prueba',
          container_extension: 'mp4',
          plot: 'Señal sintética de treinta segundos para comprobar la reproducción y los saltos.',
        },
        {
          stream_id: 2,
          category_id: '3',
          name: 'Degradado',
          container_extension: 'mkv',
          plot: 'Tres minutos con dos pistas de audio y subtítulos.',
        },
      ];
    case 'get_series_categories':
      return [{ category_id: '4', category_name: 'Documentales' }];
    case 'get_series':
      return [
        {
          series_id: 1,
          category_id: '4',
          name: 'Entre fotogramas',
          plot: 'Dos temporadas para comprobar la selección de capítulos.',
        },
      ];
    case 'get_series_info':
      if (query.get('series_id') !== '1') return { episodes: {} };
      return {
        episodes: {
          1: [
            { id: '11', episode_num: 1, title: 'La señal', container_extension: 'mkv' },
            { id: '12', episode_num: 2, title: 'El tiempo', container_extension: 'mp4' },
          ],
          2: [{ id: '21', episode_num: 1, title: 'El sonido', container_extension: 'mp4' }],
        },
      };
    default:
      return [];
  }
}

function video(req, res, clip, type) {
  const range = req.headers.range;
  const match = /^bytes=(\d+)-(\d*)$/.exec(range);
  const from = match ? Number(match[1]) : 0;
  const to = match?.[2] ? Math.min(Number(match[2]), clip.length - 1) : clip.length - 1;
  if (range && (!match || from > to)) {
    res.writeHead(416, { 'Content-Range': 'bytes */' + clip.length });
    res.end();
    return;
  }
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', to - from + 1);
  if (match) {
    res.statusCode = 206;
    res.setHeader('Content-Range', 'bytes ' + from + '-' + to + '/' + clip.length);
  }
  res.end(clip.subarray(from, to + 1));
}

const start = Date.now();
createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const { pathname, searchParams } = new URL(req.url, origin);
  if (pathname === '/player_api.php') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(xtream(searchParams)));
  } else if (pathname === '/demo.m3u') {
    res.setHeader('Content-Type', 'audio/x-mpegurl; charset=utf-8');
    res.end(m3u);
  } else if (
    pathname === '/movie/demo/demo/1.mp4' ||
    /^\/series\/demo\/demo\/(12|21)\.mp4$/.test(pathname)
  ) {
    video(req, res, clip, 'video/mp4');
  } else if (pathname === '/movie/demo/demo/2.mkv' || pathname === '/series/demo/demo/11.mkv') {
    video(req, res, tracks, 'video/x-matroska');
  } else if (pathname === '/live.m3u8' || /^\/live\/demo\/demo\/[123]\.m3u8$/.test(pathname)) {
    const first = Math.floor((Date.now() - start) / 1000);
    let playlist =
      '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:1\n#EXT-X-MEDIA-SEQUENCE:' +
      first +
      '\n#EXT-X-DISCONTINUITY-SEQUENCE:' +
      Math.floor(first / 30) +
      '\n';
    for (let n = first; n < first + 6; n++) {
      if (n !== first && n % 30 === 0) playlist += '#EXT-X-DISCONTINUITY\n';
      playlist += '#EXTINF:1.0,\n/' + n + '.ts\n';
    }
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.end(playlist);
  } else if (/^\/\d{1,10}\.ts$/.test(req.url)) {
    res.setHeader('Content-Type', 'video/mp2t');
    res.end(segments[Number(req.url.slice(1, -3)) % 30]);
  } else {
    res.writeHead(404);
    res.end();
  }
}).listen(18421, '127.0.0.1');
