// SPDX-License-Identifier: GPL-3.0-or-later
// Invented catalog that answers the desktop commands in a plain browser, for screenshots and the
// README animation. Every title, channel and programme here is made up.
import { mockIPC } from '@tauri-apps/api/mocks';
import type { Account, Broadcast, Entry, Listing, Suggestion } from '../src/api';
import type { RemoteStatus } from '../src/remote';
import type { Status } from '../src/stream';

const art = (name: string) => '/demo/art/' + name + '.webp';
const now = () => Date.now() / 1000;

function entry(value: Partial<Entry> & Pick<Entry, 'id' | 'kind' | 'title'>): Entry {
  return {
    category: '',
    logo: null,
    description: null,
    season: null,
    episode: null,
    seriesId: null,
    series: null,
    favorite: false,
    position: 0,
    duration: 0,
    label: value.title,
    locale: null,
    year: null,
    height: 1080,
    audio: ['es', 'en'],
    rating: null,
    sources: 1,
    ...value,
  };
}

const film = (
  id: string,
  title: string,
  art: string,
  year: number,
  rating: number,
  category: string,
  description: string,
  extra: Partial<Entry> = {},
) =>
  entry({
    id,
    kind: 'movie',
    title,
    logo: art,
    year,
    rating,
    category,
    description,
    duration: 6300,
    metadata: {
      backdrop: art.replace('.webp', '-wide.webp'),
      genre: category,
      director: 'Lucía Prado',
      cast: 'Mar Ortega, Iván Sáez, Clara Molina',
      seconds: '6300',
      year: String(year),
      age: '12',
    },
    ...extra,
  });

const movies: Entry[] = [
  entry({
    id: 'm1',
    kind: 'movie',
    title: 'Eclipse',
    logo: '/src/hero.webp',
    year: 2026,
    rating: 8.2,
    category: 'Ciencia ficción',
    height: 2160,
    description:
      'Una señal atraviesa el cielo de un pueblo de montaña. Para descubrir su origen, dos hermanos siguen el rastro de una sonda perdida.',
    duration: 7200,
    metadata: {
      backdrop: '/src/hero.webp',
      genre: 'Ciencia ficción, Aventura',
      director: 'Lucía Prado',
      cast: 'Mar Ortega, Iván Sáez, Clara Molina',
      seconds: '7200',
      year: '2026',
      age: '12',
    },
  }),
  film(
    'm2',
    'Horizonte',
    art('horizonte'),
    2025,
    7.6,
    'Drama',
    'Una piloto retirada vuelve a volar para cruzar el desierto.',
    {
      position: 5900,
    },
  ),
  film(
    'm3',
    'Marea alta',
    art('marea'),
    2024,
    7.1,
    'Thriller',
    'Un pueblo costero queda aislado durante la peor tormenta del siglo.',
  ),
  film(
    'm4',
    'Brasas',
    art('brasas'),
    2023,
    6.8,
    'Drama',
    'Tres hermanas heredan la panadería familiar y una deuda.',
  ),
  film(
    'm5',
    'Norte',
    art('norte'),
    2025,
    7.9,
    'Aventura',
    'Una expedición busca un valle que no aparece en los mapas.',
  ),
  film(
    'm6',
    'Órbita',
    art('orbita'),
    2026,
    8.0,
    'Ciencia ficción',
    'La última estación orbital pierde el contacto con la Tierra.',
  ),
  film(
    'm7',
    'Ciudad de cristal',
    art('cristal'),
    2022,
    6.9,
    'Thriller',
    'Un arquitecto descubre que su edificio esconde un piso que no existe.',
  ),
  film(
    'm8',
    'La travesía',
    art('travesia'),
    2024,
    7.3,
    'Aventura',
    'Dos desconocidos comparten un velero de Cádiz a Canarias.',
  ),
  film(
    'm9',
    'Silencio blanco',
    art('silencio'),
    2021,
    7.0,
    'Drama',
    'Un refugio de montaña, una avalancha y un secreto.',
  ),
];

const shows: Entry[] = [
  ['s1', 'Faro', 'faro', 2025, 8.4, 'Misterio', 'Una farera recibe mensajes de un barco hundido.'],
  ['s2', 'Frontera', 'frontera', 2024, 7.8, 'Drama', 'Dos familias a ambos lados de un río.'],
  [
    's3',
    'Código ámbar',
    'codigo',
    2026,
    8.1,
    'Thriller',
    'Una unidad busca a niños desaparecidos.',
  ],
  ['s4', 'La academia', 'academia', 2023, 7.2, 'Comedia', 'Profesores novatos en un internado.'],
].map(([id, title, name, year, rating, category, description]) =>
  entry({
    id: String(id),
    kind: 'series',
    title: String(title),
    logo: art(String(name)),
    year: Number(year),
    rating: Number(rating),
    category: String(category),
    description: String(description),
    metadata: {
      backdrop: art(String(name) + '-wide'),
      genre: String(category),
      cast: 'Nerea Gil, Pablo Ruiz',
      year: String(year),
    },
  }),
);

const episodes: Entry[] = [1, 2].flatMap((season) =>
  [1, 2, 3, 4, 5, 6].map((n) =>
    entry({
      id: 'e' + String(season) + String(n),
      kind: 'episode',
      title:
        ['La señal', 'Niebla', 'El naufragio', 'Bajamar', 'La carta', 'Luz de faro'][n - 1] ?? '',
      season,
      episode: n,
      seriesId: 's1',
      series: 'Faro',
      logo: art('faro-wide'),
      duration: 3000,
      position: season === 1 && n < 3 ? 3000 : season === 1 && n === 3 ? 1200 : 0,
      description: 'La farera encuentra una nueva pista en la costa.',
    }),
  ),
);

const channel = (
  id: string,
  title: string,
  locale: string,
  category: string,
  sources = 1,
  height = 1080,
) => entry({ id, kind: 'live', title, locale, category, sources, height, audio: [] });

const channels: Entry[] = [
  channel('c1', 'Canal Norte', 'ES', 'Generalistas', 4),
  channel('c2', 'Canal 24 horas', 'ES', 'Noticias', 2),
  channel('c3', 'Estadio', 'ES', 'Deportes', 3),
  channel('c4', 'Cocina y casa', 'ES', 'Estilo de vida'),
  channel('c5', 'Cine clásico', 'ES', 'Cine', 2),
  channel('c6', 'Planeta azul', 'ES', 'Documentales'),
  channel('c7', 'Ritmo', 'ES', 'Música'),
  channel('c8', 'Canal du Sud', 'FR', 'Generalistas'),
  channel('c9', 'North One', 'GB', 'Generalistas', 2),
  channel('c10', 'Kids Club', 'GB', 'Infantil'),
  channel('c11', 'Sportiva', 'IT', 'Deportes', 2),
  channel('c12', 'Atlántico', 'PT', 'Generalistas'),
];

const programmes: Record<string, string[]> = {
  c1: ['Las mañanas', 'Informativo', 'El tiempo', 'Cine de sobremesa', 'El concurso'],
  c2: ['Noticias 24 horas', 'Economía al día', 'Entrevista'],
  c3: ['Previa', 'Fútbol: Norte - Sur', 'Resumen de la jornada'],
  c4: ['Pan de pueblo', 'Arroces', 'Postres de otoño'],
  c5: ['Ciclo de oeste', 'Cine negro', 'Comedia de los 50'],
  c6: ['Océanos', 'Volcanes', 'La sabana'],
  c7: ['Éxitos', 'Acústico', 'Top 40'],
  c8: ['Le journal', 'Documentaire', 'Cuisine du sud'],
  c9: ['Morning call', 'The north report', 'Quiz night'],
  c10: ['Cartoons', 'Story time', 'Science club'],
  c11: ['Calcio: Nord - Sud', 'Studio sport', 'Basket'],
  c12: ['Jornal', 'Viagens', 'Música ao vivo'],
};
/** Programmes of three quarters of an hour, offset by channel so the grid is not a wall. */
function day(id: string): Broadcast[] {
  const titles = programmes[id] ?? ['Programa'];
  const shift = (Number(id.slice(1)) % 4) * 900;
  const first = Math.floor(now() / 3600) * 3600 - 4 * 3600 - shift;
  return Array.from({ length: 64 }, (_, i) => ({
    title: titles[i % titles.length] ?? '',
    start: first + i * 2700,
    stop: first + (i + 1) * 2700,
    description: 'Programa inventado para la demostración.',
  }));
}

const all = [...movies, ...shows, ...channels];
const find = (kind: string, media: string) =>
  [...all, ...episodes].find((e) => e.id === media && e.kind === kind);

const account: Account = {
  id: 1,
  active: true,
  name: 'Salón',
  kind: 'xtream',
  updated: now(),
  live: channels.length,
  movie: movies.length,
  series: shows.length,
  guided: now(),
};

function browse(listing: Listing) {
  const { kind, category, query, offset, limit } = listing;
  let items: Entry[];
  if (kind === 'continue' || kind === 'continue-movie' || kind === 'continue-series')
    items = [movies[1], { ...episodes[2], title: 'El naufragio' } as Entry].filter(
      (e): e is Entry => Boolean(e),
    );
  else if (kind === 'new-movie') items = movies.slice(0, 6);
  else if (kind === 'new-series') items = shows;
  else if (kind === 'favorites') items = all.filter((e) => e.favorite);
  else if (kind === 'recent') items = [movies[1], episodes[2]].filter((e): e is Entry => !!e);
  else if (kind === '') items = all;
  else items = all.filter((e) => e.kind === kind);
  if (category) items = items.filter((e) => e.category === category);
  if (query) {
    const q = query.toLowerCase();
    items = items.filter((e) => e.title.toLowerCase().includes(q));
  }
  const pool = kind === 'live' ? channels : kind === 'movie' ? movies : shows;
  const categories = [...new Set(pool.map((e) => e.category))];
  return { items: items.slice(offset, offset + limit), total: items.length, categories };
}

let playing: Entry | null = null;
let started = 0;
function status(): Status {
  const live = playing?.kind === 'live';
  const uptime = now() - started;
  return {
    state: 'playing',
    volume: 70,
    muted: false,
    fullscreen: false,
    seekable: !live,
    fill: false,
    speed: 1,
    position: live ? uptime : 2400 + uptime,
    duration: live ? 0 : (playing?.duration ?? 7200),
    buffered: 30,
    retries: 0,
    width: 1920,
    height: 1080,
    error: null,
    tracks: [
      { kind: 'audio', id: 1, lang: 'spa', title: 'Castellano', selected: true },
      { kind: 'audio', id: 2, lang: 'eng', title: 'English', selected: false },
      { kind: 'sub', id: 1, lang: 'spa', title: '', selected: false },
      { kind: 'sub', id: 2, lang: 'eng', title: '', selected: false },
    ],
    source: 1,
    sources: playing?.sources ?? 1,
    switches: 0,
    reason: null,
    stats: {
      speed: 1_100_000 + Math.sin(uptime) * 300_000,
      buffer: 6 + Math.sin(uptime / 3) * 1.5,
      stored: 6_000_000,
      received: 22_000_000 + uptime * 1_000_000,
      videoBitrate: 5_600_000,
      audioBitrate: 128_000,
      video: 'h264',
      audio: 'aac',
      channels: 'stereo',
      sampleRate: 48000,
      format: 'yuv420p',
      decoder: 'd3d11va',
      transfer: 'bt.1886',
      frames: 25,
      shown: 25,
      dropped: 0,
      sync: 0.001,
      pauses: 0,
      uptime,
    },
  };
}

/** QR code of an invented address on a home network. */
const qr = {
  size: 29,
  path: 'M0 0h7v1h-7zM9 0h1v1h-1zM11 0h4v1h-4zM18 0h1v1h-1zM22 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h2v1h-2zM11 1h2v1h-2zM14 1h4v1h-4zM19 1h2v1h-2zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM10 2h1v1h-1zM12 2h1v1h-1zM14 2h1v1h-1zM16 2h1v1h-1zM18 2h3v1h-3zM22 2h1v1h-1zM24 2h3v1h-3zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM8 3h3v1h-3zM13 3h2v1h-2zM16 3h3v1h-3zM20 3h1v1h-1zM22 3h1v1h-1zM24 3h3v1h-3zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM8 4h1v1h-1zM10 4h1v1h-1zM12 4h4v1h-4zM17 4h1v1h-1zM19 4h2v1h-2zM22 4h1v1h-1zM24 4h3v1h-3zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM10 5h1v1h-1zM16 5h2v1h-2zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h7v1h-7zM8 7h1v1h-1zM10 7h2v1h-2zM13 7h4v1h-4zM20 7h1v1h-1zM1 8h1v1h-1zM3 8h4v1h-4zM8 8h1v1h-1zM10 8h2v1h-2zM14 8h4v1h-4zM19 8h1v1h-1zM21 8h2v1h-2zM24 8h2v1h-2zM27 8h1v1h-1zM2 9h2v1h-2zM7 9h1v1h-1zM14 9h1v1h-1zM18 9h2v1h-2zM21 9h1v1h-1zM24 9h1v1h-1zM26 9h2v1h-2zM0 10h3v1h-3zM4 10h5v1h-5zM11 10h1v1h-1zM13 10h1v1h-1zM15 10h4v1h-4zM22 10h1v1h-1zM0 11h2v1h-2zM3 11h1v1h-1zM7 11h1v1h-1zM10 11h2v1h-2zM13 11h5v1h-5zM19 11h1v1h-1zM21 11h1v1h-1zM24 11h1v1h-1zM28 11h1v1h-1zM1 12h2v1h-2zM5 12h4v1h-4zM11 12h1v1h-1zM15 12h1v1h-1zM18 12h2v1h-2zM21 12h3v1h-3zM27 12h1v1h-1zM0 13h1v1h-1zM5 13h1v1h-1zM7 13h2v1h-2zM11 13h2v1h-2zM17 13h1v1h-1zM20 13h1v1h-1zM22 13h1v1h-1zM24 13h1v1h-1zM26 13h3v1h-3zM1 14h2v1h-2zM4 14h3v1h-3zM8 14h2v1h-2zM14 14h1v1h-1zM16 14h1v1h-1zM19 14h3v1h-3zM25 14h1v1h-1zM27 14h2v1h-2zM4 15h1v1h-1zM8 15h1v1h-1zM11 15h2v1h-2zM15 15h2v1h-2zM20 15h3v1h-3zM25 15h2v1h-2zM0 16h1v1h-1zM3 16h1v1h-1zM6 16h3v1h-3zM10 16h3v1h-3zM19 16h3v1h-3zM25 16h1v1h-1zM28 16h1v1h-1zM0 17h2v1h-2zM3 17h1v1h-1zM5 17h1v1h-1zM7 17h1v1h-1zM9 17h1v1h-1zM13 17h1v1h-1zM17 17h3v1h-3zM21 17h1v1h-1zM23 17h2v1h-2zM0 18h2v1h-2zM3 18h1v1h-1zM5 18h2v1h-2zM8 18h2v1h-2zM12 18h1v1h-1zM16 18h1v1h-1zM19 18h1v1h-1zM23 18h4v1h-4zM28 18h1v1h-1zM0 19h2v1h-2zM3 19h1v1h-1zM7 19h2v1h-2zM10 19h1v1h-1zM15 19h2v1h-2zM18 19h1v1h-1zM21 19h2v1h-2zM25 19h2v1h-2zM28 19h1v1h-1zM0 20h2v1h-2zM4 20h6v1h-6zM17 20h2v1h-2zM20 20h5v1h-5zM26 20h1v1h-1zM8 21h10v1h-10zM19 21h2v1h-2zM24 21h3v1h-3zM0 22h7v1h-7zM10 22h3v1h-3zM15 22h1v1h-1zM19 22h2v1h-2zM22 22h1v1h-1zM24 22h1v1h-1zM26 22h2v1h-2zM0 23h1v1h-1zM6 23h1v1h-1zM8 23h2v1h-2zM12 23h1v1h-1zM14 23h2v1h-2zM17 23h1v1h-1zM20 23h1v1h-1zM24 23h2v1h-2zM27 23h2v1h-2zM0 24h1v1h-1zM2 24h3v1h-3zM6 24h1v1h-1zM8 24h2v1h-2zM12 24h1v1h-1zM16 24h9v1h-9zM27 24h2v1h-2zM0 25h1v1h-1zM2 25h3v1h-3zM6 25h1v1h-1zM8 25h3v1h-3zM12 25h2v1h-2zM17 25h2v1h-2zM20 25h1v1h-1zM23 25h1v1h-1zM25 25h1v1h-1zM27 25h1v1h-1zM0 26h1v1h-1zM2 26h3v1h-3zM6 26h1v1h-1zM9 26h3v1h-3zM14 26h3v1h-3zM18 26h2v1h-2zM24 26h5v1h-5zM0 27h1v1h-1zM6 27h1v1h-1zM8 27h2v1h-2zM11 27h1v1h-1zM14 27h1v1h-1zM16 27h1v1h-1zM18 27h1v1h-1zM22 27h1v1h-1zM24 27h1v1h-1zM26 27h1v1h-1zM28 27h1v1h-1zM0 28h7v1h-7zM9 28h2v1h-2zM13 28h1v1h-1zM15 28h1v1h-1zM18 28h1v1h-1zM20 28h2v1h-2zM23 28h3v1h-3z',
};
const networks = [{ address: '192.168.1.20', name: 'Wi-Fi' }];
let remote: RemoteStatus = { address: null, networks, code: null, phones: [] };
const remoteOn = (): RemoteStatus => ({
  address: 'http://192.168.1.20:8790',
  networks,
  code: { digits: '482 913', expires: now() + 300, ...qr },
  phones: [],
});

function answer(command: string, args: Record<string, unknown>): unknown {
  switch (command) {
    case 'app_info':
      return { name: 'HerreraTV', version: '0.4.0' };
    case 'accounts':
    case 'activate':
      return [account];
    case 'connect':
      return account;
    case 'update_status':
      return { state: 'current' };
    case 'subscription':
      return {
        status: 'Active',
        expires: now() + 200 * 86400,
        connections: 2,
        active: 1,
        trial: false,
      };
    case 'browse':
      return browse(args.listing as Listing);
    case 'category_rows':
      return (args.groups as [string, string][]).map(([kind, category]) =>
        all.filter((e) => e.kind === kind && e.category === category),
      );
    case 'facets':
      return {
        genres: [
          ['Drama', 4],
          ['Ciencia ficción', 2],
          ['Thriller', 2],
          ['Aventura', 2],
        ],
        languages: [
          ['es', 9],
          ['en', 9],
        ],
        years: [2021, 2022, 2023, 2024, 2025, 2026].map((y) => [y, 2]),
        heights: [
          [2160, 1],
          [1080, 8],
        ],
        rated: true,
      };
    case 'recommend':
      return [
        { kind: 'for-you', seed: null, items: [movies[0], ...movies.slice(2)] },
        { kind: 'because', seed: 'Horizonte', items: movies.slice(4, 9) },
        { kind: 'top-series', seed: null, items: shows },
      ] as Suggestion[];
    case 'similar':
      return movies.slice(2, 8);
    case 'variants': {
      const item = find(String(args.kind), String(args.media));
      return item ? [item] : [];
    }
    case 'title_info': {
      const item = find(String(args.kind), String(args.media));
      return {
        item: { ...item, enriched: true },
        episodes:
          item?.kind === 'series'
            ? episodes.map((e) => ({ ...e, seriesId: item.id, series: item.title }))
            : [],
        stremio: false,
      };
    }
    case 'on_air':
    case 'timetable':
      return (args.media as string[]).map((id) => ({
        id,
        guide: {
          account: 1,
          channel: id,
          source: 'Salón',
          name: channels.find((c) => c.id === id)?.title ?? id,
          manual: false,
          active: true,
        },
        items: day(id),
      }));
    case 'schedule':
      return day(String(args.media));
    case 'refresh_guide':
      return 0;
    case 'guide_channels':
      return [];
    case 'play': {
      const request = args.request as { kind: string; media: string };
      const item = find(request.kind, request.media) ?? null;
      playing = item;
      started = now();
      if (item?.kind !== 'live') return [];
      return Array.from({ length: item.sources }, (_, i) => ({
        ...item,
        stream: i + 1,
        label: item.title + ' ' + (['FHD', 'HD', 'SD', '4K'][i] ?? ''),
        height: [1080, 720, 576, 2160][i] ?? 1080,
      }));
    }
    case 'control':
      return args.action === 'stop' ? null : status();
    case 'check_link':
      return { delay: 140, size: null };
    case 'remote_status':
      return remote;
    case 'remote_start':
    case 'remote_code':
      return (remote = remoteOn());
    case 'remote_stop':
      return (remote = { address: null, networks, code: null, phones: [] });
    case 'cast_status':
    case 'network_health':
      return null;
    case 'clear_history':
      return 0;
    case 'list_titles':
      return [];
    default:
      return null;
  }
}

export function serve() {
  Object.assign(globalThis, { isTauri: true });
  mockIPC(
    (command, payload) => {
      const args = (payload ?? {}) as Record<string, unknown>;
      return answer(command, args);
    },
    { shouldMockEvents: true },
  );
}
