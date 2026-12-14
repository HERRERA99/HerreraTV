// SPDX-License-Identifier: GPL-3.0-or-later
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import process from 'node:process';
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
const port = Number(process.argv[2] ?? 18421);
const origin = 'http://127.0.0.1:' + port;
const clip = readFileSync(cwd + 'clip.mp4');
const tracks = readFileSync(cwd + 'tracks.mkv');
const m3u = [
  '#EXTM3U url-tvg="' + origin + '/guide.xml"',
  '#EXTINF:-1 tvg-id="live-1" group-title="Directo",Canal de prueba',
  origin + '/live.m3u8',
  '#EXTINF:-1 tvg-id="Norte.es" group-title="Directo",ES: CANAL NORTE HD',
  origin + '/live.m3u8?norte',
  // Also in the Xtream account, so both sources share a row of the guide.
  '#EXTINF:-1 group-title="Directo",ES: LA 1 HD',
  origin + '/live.m3u8?la1',
  '#EXTINF:-1 group-title="Películas",Cortometraje de prueba',
  origin + '/movie/demo/demo/1.mp4',
  '',
].join('\n');
writeFileSync(cwd + 'demo.m3u', m3u);

const now = () => Math.floor(Date.now() / 1000);
// Several sources per channel. Source 1 goes silent after a while and source 3 never opens,
// so the player has to move on by itself.
const channels = [
  { id: 1, name: 'ES: LA 1 FHD', group: '1', guide: 'La1.es' },
  { id: 2, name: 'ES: LA 1 HD', group: '1', guide: 'La1.es' },
  { id: 3, name: 'ES: LA 1 4K', group: '1', guide: 'La1.es' },
  { id: 4, name: 'ES: LA 1 SD', group: '1', guide: 'La1.es' },
  { id: 5, name: 'ES: CANAL 24H HD', group: '1', guide: 'Canal24h.es' },
  { id: 6, name: 'ES: CANAL 24H SD', group: '1', guide: 'Canal24h.es' },
  { id: 7, name: '====== DEPORTES ======', group: '2' },
  { id: 8, name: 'ES: ESTADIO FHD', group: '2', guide: 'Estadio.es' },
  { id: 9, name: 'UK: NORTH ONE HD', group: '7' },
  { id: 10, name: 'FR: CANAL DU SUD HD', group: '8', guide: 'Sud.fr' },
  // The provider sends the guide of another channel, to be corrected by hand.
  { id: 11, name: 'ES: COCINA HD', group: '1', guide: 'Tienda.es' },
];
// Pass a number as second argument to try a large catalogue.
const extra = Number(process.argv[3] ?? 0);
for (let i = 1; i <= extra; i++)
  channels.push({ id: 1000 + i, name: 'ES: SINTETICO ' + i, group: '1' });
const silence = 14_000;
const opened = new Map();

const names = {
  'La1.es': 'La 1',
  'Canal24h.es': 'Canal 24 horas',
  'Estadio.es': 'Estadio',
  'Sud.fr': 'Canal du Sud',
  'Tienda.es': 'La Tienda en Casa',
  'Fogones.es': 'Fogones Televisión',
  'North.uk': 'North Television One',
};
const programmes = {
  'La1.es': ['Las mañanas', 'Informativo', 'El tiempo', 'Cine de sobremesa', 'El concurso'],
  'Canal24h.es': ['Noticias 24 horas', 'Economía al día', 'Entrevista'],
  'Estadio.es': ['Previa', 'Fútbol: Norte - Sur', 'Resumen de la jornada'],
  'Sud.fr': ['Le journal', 'Documentaire', 'Cuisine du sud'],
  'Tienda.es': ['Venta directa', 'Ofertas del día'],
  'Fogones.es': ['Pan de pueblo', 'Arroces', 'Postres de otoño'],
  'North.uk': ['Morning call', 'The north report'],
  'Norte.es': ['Buenos días, norte', 'Rutas de montaña'],
};
/** Eight days of invented programmes, some already on air. */
function timetable(channel) {
  const titles = programmes[channel] ?? ['Evening news', 'Quiz night', 'Late film'];
  const first = Math.floor(now() / 3600) * 3600 - 2 * 3600;
  return Array.from({ length: 60 }, (_, i) => ({
    title: titles[i % titles.length],
    start: first + i * 2700,
    stop: first + (i + 1) * 2700,
    description: 'Programa inventado para probar la guía.',
  }));
}
/** Guide of the Xtream account, or of the playlist. */
function xmltv(list) {
  const date = (n) => new Date(n * 1000).toISOString().replace(/\D/g, '').slice(0, 14) + ' +0000';
  const heads = list
    .filter((channel) => names[channel])
    .map((id) => `<channel id="${id}"><display-name>${names[id]}</display-name></channel>`);
  const rows = list.flatMap((channel) =>
    timetable(channel)
      // One channel has holes between its programmes.
      .filter((_, i) => channel !== 'Canal24h.es' || i % 5 < 3)
      .map(
        (p) =>
          `<programme start="${date(p.start)}" stop="${date(p.stop)}" channel="${channel}">` +
          `<title>${p.title}</title><desc>${p.description}</desc></programme>`,
      ),
  );
  return '<?xml version="1.0" encoding="UTF-8"?><tv>' + heads.join('') + rows.join('') + '</tv>';
}

const movies = [
  ['ES: Eclipse (2026)', '5', 'Ciencia ficción, Aventura', 8.2],
  ['EN: Eclipse (2026)', '5', 'Science Fiction, Adventure', 8.2],
  ['ES: Horizonte 4K (2025)', '5', 'Ciencia ficción', 7.4],
  ['ES: La última señal (2024)', '5', 'Ciencia ficción, Misterio', 7.9],
  ['LAT: Umbral (2023)', '5', 'Ciencia ficción', 6.8],
  ['ES: Medianoche (2019)', '5', 'Suspense', 7.1],
  ['ES: La distancia (2021)', '6', 'Drama', 7.6],
  ['ES: A la deriva (2022)', '6', 'Aventura, Drama', 6.3],
  ['ES: La cumbre (1998)', '6', 'Aventura', 8],
  ['ES: Viento del norte (1987)', '6', 'Drama', 7.2],
  ['FR: Le refuge (2020)', '6', 'Drame', 7],
  ['ES: Punto de fuga (2026)', '6', 'Acción, Suspense', 5.9],
  ['ES: Lejos de casa (2025)', '6', 'Comedia, Familia', 7.8],
];

// Local account at 127.0.0.1:18421, or the port given as an argument.
// Never use real credentials here.
function xtream(query) {
  if (query.get('username') !== 'demo' || query.get('password') !== 'demo') {
    return { user_info: { auth: 0 } };
  }
  switch (query.get('action')) {
    case null:
      return {
        user_info: {
          auth: 1,
          status: 'Active',
          exp_date: String(now() + 200 * 86400),
          max_connections: '2',
          active_cons: '1',
          allowed_output_formats: ['m3u8'],
        },
      };
    case 'get_live_categories':
      return [
        { category_id: '1', category_name: 'Generalistas' },
        { category_id: '2', category_name: 'Deportes' },
        { category_id: '7', category_name: 'UK' },
        { category_id: '8', category_name: 'Francia' },
      ];
    case 'get_live_streams':
      return channels.map(({ id, name, group, guide }) => ({
        name,
        stream_id: id,
        category_id: group,
        epg_channel_id: guide ?? null,
      }));
    case 'get_short_epg':
      return {
        epg_listings: timetable('')
          .filter((p) => p.stop > now())
          .slice(0, 4)
          .map((p) => ({
            title: Buffer.from(p.title).toString('base64'),
            description: Buffer.from(p.description).toString('base64'),
            start_timestamp: String(p.start),
            stop_timestamp: String(p.stop),
          })),
      };
    case 'get_vod_categories':
      return [
        { category_id: '3', category_name: 'Cortometrajes' },
        { category_id: '5', category_name: 'Ciencia ficción' },
        { category_id: '6', category_name: 'Aventura' },
      ];
    case 'get_vod_streams':
      return [
        {
          stream_id: 1,
          category_id: '3',
          name: 'Cortometraje de prueba',
          added: 1730000000,
          container_extension: 'mp4',
          plot: 'Señal sintética de treinta segundos para comprobar la reproducción y los saltos.',
        },
        {
          stream_id: 2,
          category_id: '3',
          name: 'Degradado',
          added: 1740000000,
          container_extension: 'mkv',
          plot: 'Tres minutos con dos pistas de audio y subtítulos.',
        },
        ...movies.map(([name, group, genre, rating], i) => ({
          stream_id: i + 3,
          category_id: group,
          name,
          genre,
          rating,
          added: 1760000000 - i * 86400,
          ...(i === 0
            ? {
                backdrop_path: [origin + '/cover.png'],
                plot: 'Una señal atraviesa el cielo de un pueblo de montaña. Dos hermanos siguen el rastro de una expedición perdida para descubrir su origen.',
              }
            : {}),
          container_extension: i === 2 ? 'mkv' : 'mp4',
        })),
      ];
    case 'get_vod_info':
      return {
        info: {
          backdrop_path: [origin + '/cover.png', origin + '/cover.png?2', origin + '/still.png'],
          genre: movies[query.get('vod_id') - 3]?.[2] ?? 'Cortometraje',
          // The two editions of the same film share their identifiers.
          ...(['3', '4'].includes(query.get('vod_id'))
            ? { o_name: 'Eclipse at Dawn', tmdb_id: '550', imdb_id: 'tt0137523' }
            : {}),
          youtube_trailer: 'aqz-KE-bpKQ',
          plot: 'Una señal atraviesa el cielo de un pueblo de montaña. Para descubrir su origen, dos hermanos siguen el rastro de una expedición perdida.',
          director: 'Clara Montes',
          cast: 'Elena Vidal, Marco Ríos, Sara Luna',
          country: 'España',
          rating: movies[query.get('vod_id') - 3]?.[3] ?? 6.5,
          bitrate: 1450,
          releasedate: '2026-03-16',
          age: '12+',
          duration_secs: query.get('vod_id') === '1' ? 30 : 180,
          video: {
            width: 1280,
            height: 720,
            codec_name: 'h264',
            profile: 'High',
            pix_fmt: 'yuv420p',
            avg_frame_rate: '25/1',
            display_aspect_ratio: '16:9',
          },
          audio: { codec_name: 'aac', channels: 2, sample_rate: '48000' },
        },
      };
    case 'get_series_categories':
      return [{ category_id: '4', category_name: 'Documentales' }];
    case 'get_series':
      return [
        {
          series_id: 1,
          category_id: '4',
          name: 'ES: Entre fotogramas',
          genre: 'Documental',
          rating: 8.7,
          last_modified: 1740000000,
          plot: 'Dos temporadas para comprobar la selección de capítulos.',
        },
      ];
    case 'get_series_info':
      if (query.get('series_id') !== '1') return { episodes: {} };
      return {
        info: {
          backdrop_path: [origin + '/cover.png'],
          genre: 'Documental, Cine',
          rating: '8.7',
          year: 2025,
          director: 'Javier Lago',
          plot: 'Del primer boceto a la sala de montaje, un equipo de cineastas revela cómo construye mundos a través de la luz y el sonido.',
        },
        seasons: [
          {
            season_number: 1,
            name: 'La luz',
            air_date: '2025-02-10',
            overview: 'Seis semanas de rodaje en la montaña.',
          },
          { season_number: 2, name: 'El sonido', air_date: '2026-02-09' },
        ],
        episodes: {
          1: [
            {
              id: '11',
              episode_num: 1,
              title: 'La señal',
              info: {
                movie_image: origin + '/cover.png',
                duration_secs: 180,
                plot: 'El equipo explora las montañas en busca de la luz perfecta.',
              },
              container_extension: 'mkv',
            },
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
  if (pathname === '/xmltv.php' || pathname === '/guide.xml') {
    const playlist = pathname === '/guide.xml';
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.end(xmltv(playlist ? ['Norte.es'] : Object.keys(names)));
  } else if (pathname === '/cover.png' || pathname === '/still.png') {
    res.setHeader('Content-Type', 'image/png');
    res.end(readFileSync(new URL('../apps/desktop/src/hero.png', import.meta.url)));
  } else if (pathname === '/player_api.php') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(xtream(searchParams)));
  } else if (pathname === '/demo.m3u') {
    res.setHeader('Content-Type', 'audio/x-mpegurl; charset=utf-8');
    res.end(m3u);
  } else if (
    /^\/movie\/demo\/demo\/(1|[346789]|1[0-5])\.mp4$/.test(pathname) ||
    /^\/series\/demo\/demo\/(12|21)\.mp4$/.test(pathname)
  ) {
    video(req, res, clip, 'video/mp4');
  } else if (/^\/(movie\/demo\/demo\/[25]|series\/demo\/demo\/11)\.mkv$/.test(pathname)) {
    video(req, res, tracks, 'video/x-matroska');
  } else if (pathname === '/live/demo/demo/3.m3u8') {
    res.writeHead(503);
    res.end();
  } else if (pathname === '/live.m3u8' || /^\/live\/demo\/demo\/\d+\.m3u8$/.test(pathname)) {
    if (pathname.endsWith('/1.m3u8')) {
      const last = opened.get(pathname);
      // A new viewer starts the clock again.
      if (!last || Date.now() - last.seen > 15_000)
        opened.set(pathname, { since: Date.now(), seen: 0 });
      const visit = opened.get(pathname);
      visit.seen = Date.now();
      // Keep the connection open without answering, as an overloaded provider does.
      if (Date.now() - visit.since > silence) return;
    }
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
}).listen(port, '127.0.0.1');
