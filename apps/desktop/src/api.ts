// SPDX-License-Identifier: GPL-3.0-or-later
import { invoke, isTauri } from '@tauri-apps/api/core';
import { preferences } from './preferences';
import type { NetworkFix, NetworkHealth } from './network';
import type { CastQuality, CastStatus } from './TvCast';
import type { RemotePlaying, RemoteStatus } from './remote';

export type SourceKind = 'xtream' | 'url' | 'file' | 'stremio';
export interface AddonInfo {
  name: string;
  resources: string[];
}
export function addonCapabilities(resources: string[]) {
  const labels: Record<string, string> = {
    catalog: 'Catálogo',
    meta: 'Fichas',
    stream: 'Proveedor de streams',
    subtitles: 'Subtítulos',
  };
  return resources
    .map((key) => labels[key])
    .filter(Boolean)
    .join(' · ');
}
export interface Source {
  kind: SourceKind;
  url: string;
  username: string;
  password: string;
}
export interface Choice {
  key: number;
  label: string;
  torrent: boolean;
  /** Reported by the add-on. */
  seeds: number | null;
  /** The add-on prepares the link when it is opened, which may have side effects. */
  onDemand: boolean;
}
/** Answer of a working link. */
export interface Reach {
  /** Milliseconds until the first bytes arrived. */
  delay: number;
  size: number | null;
}
export interface Candidate {
  id: string;
  name: string;
  year: string;
}
export interface Addon {
  id: number;
  name: string;
}
export interface Account {
  streamAddons?: Addon[];
  active: boolean;
  resources?: string[];
  id: number;
  name: string;
  kind: SourceKind;
  updated: number;
  live: number;
  movie: number;
  series: number;
  /** Last import of the programme guide in Unix seconds, or zero. */
  guided: number;
}
export interface Subscription {
  status: string | null;
  expires: number | null;
  connections: number | null;
  active: number | null;
  trial: boolean;
}
export type MediaKind = 'live' | 'movie' | 'series' | 'episode';
export type Filter = Exclude<MediaKind, 'episode'> | 'favorites' | 'recent' | '';
export type Metadata = Record<string, string | undefined>;
export interface Entry {
  stream?: number;
  torrent?: boolean;
  variant?: string;
  metadata?: Metadata;
  enriched?: boolean;
  /** Last playback in Unix milliseconds. */
  played?: number | null;
  id: string;
  kind: MediaKind;
  title: string;
  category: string;
  logo: string | null;
  description: string | null;
  season: number | null;
  episode: number | null;
  seriesId: string | null;
  series: string | null;
  favorite: boolean;
  position: number;
  duration: number;
  /** Name exactly as the provider wrote it. */
  label: string;
  /** Language of a title (`es`) or country of a channel (`ES`). */
  locale: string | null;
  year: number | null;
  /** Nominal vertical resolution. */
  height: number | null;
  /** Audio languages known so far. */
  audio: string[];
  rating: number | null;
  /** Interchangeable sources of a channel. */
  sources: number;
}
export interface Page {
  items: Entry[];
  total: number;
  categories: string[];
}
export type CatalogKind = 'movie' | 'series';
export type RowKind = Filter | 'continue' | `continue-${CatalogKind}` | `new-${CatalogKind}`;
export type Sort = '' | 'added' | 'title' | 'title-desc' | 'year' | 'year-asc' | 'rating';
export interface Filters {
  genre?: string;
  language?: string;
  from?: number;
  to?: number;
  rating?: number;
  state?: 'unseen' | 'started' | 'seen';
  /** Minimum vertical resolution. */
  height?: number;
  sort?: Sort;
  /** Type shown in lists that mix them. */
  only?: Exclude<MediaKind, 'episode'>;
  grouped?: boolean;
  safe?: boolean;
}
export interface Listing {
  kind: RowKind;
  category: string;
  query: string;
  offset: number;
  limit: number;
  filters?: Filters;
  total?: number;
}
/** Values found in a catalog, with how many titles have each. */
export interface Facets {
  genres: [string, number][];
  languages: [string, number][];
  years: [number, number][];
  heights: [number, number][];
  rated: boolean;
}
export interface Suggestion {
  kind: 'for-you' | 'because' | 'top-movie' | 'top-series' | 'discover';
  seed: string | null;
  items: Entry[];
}
/** Programme of a channel. Times in Unix seconds. */
export interface Broadcast {
  start: number;
  stop: number;
  title: string;
  description: string | null;
}
/** Guide channel used by a catalog channel. */
export interface GuideMatch {
  account: number;
  channel: string;
  source: string;
  name: string;
  /** Chosen by the viewer. */
  manual: boolean;
  /** False while the source of a correction is disabled. */
  active: boolean;
}
export interface Timetable {
  id: string;
  guide: GuideMatch | null;
  items: Broadcast[];
}
/** Guide channel offered to correct a match. */
export interface GuideChannel {
  account: number;
  source: string;
  channel: string;
  name: string;
  /** Title on air, when its programmes are stored. */
  current: string | null;
}
export type HistoryScope =
  | { type: 'all' }
  | { type: 'kind'; kind: Exclude<MediaKind, 'series'> }
  | { type: 'one'; kind: MediaKind; media: string };
export interface PlayRequest {
  id: number;
  kind: MediaKind;
  media: string;
  session: number;
  start: number;
  volume: number;
  muted: boolean;
  auto: boolean;
  audio: string;
  subtitles: string;
}

export const types = {
  live: 'En directo',
  movie: 'Películas',
  series: 'Series',
  episode: 'Episodios',
  favorites: 'Favoritos',
  recent: 'Historial',
  '': 'Buscar',
};
export const sources = {
  stremio: 'Addon de Stremio',
  xtream: 'Xtream Codes',
  url: 'URL M3U',
  file: 'Archivo M3U',
};

const messages: Record<string, string> = {
  stream_expired: 'La fuente ha caducado o está desactivada. Elige otra fuente.',
  torrent_start: 'No se pudo iniciar el motor de torrents.',
  torrent_disk: 'No se pudo preparar la descarga temporal. Comprueba el espacio disponible.',
  torrent_timeout:
    'No se recibieron los datos del torrent a tiempo. Prueba otra fuente con más semillas.',
  torrent_metadata: 'No se pudo obtener la información del torrent. Prueba otra fuente.',
  torrent_file: 'El archivo solicitado no está en el torrent.',
  invalid_addon: 'El manifiesto o la respuesta del addon no es compatible.',
  unsupported_stream:
    'Los addons no ofrecen enlaces directos para esta acción. Elige la fuente al reproducir.',
  invalid_source: 'Comprueba la dirección, el usuario y la contraseña.',
  unauthorized: 'Acceso rechazado. Comprueba los datos y la vigencia de tu cuenta.',
  network: 'No se pudo contactar con el proveedor. Revisa la dirección y tu conexión.',
  timeout: 'El proveedor ha tardado demasiado. Vuelve a intentarlo.',
  too_large: 'La respuesta supera el tamaño admitido.',
  file: 'No se pudo leer el archivo. Comprueba que sigue disponible.',
  invalid_catalog: 'El proveedor no ha devuelto un catálogo compatible.',
  empty: 'La fuente no contiene títulos reproducibles.',
  hls: 'Es una emisión HLS individual. Selecciona una lista M3U de canales.',
  credentials: 'Windows no ha podido proteger o descifrar los datos de esta cuenta.',
  database: 'No se ha podido abrir o actualizar la biblioteca local.',
  not_found: 'Este elemento ya no está disponible. Actualiza la fuente.',
  invalid: 'Comprueba los datos introducidos.',
  busy: 'Hay otra operación en curso. Espera a que termine.',
  runtime: 'No se encuentra libmpv. Ejecuta scripts/prepare-player.ps1 y vuelve a intentarlo.',
  source: 'La emisión no está disponible. Prueba otro canal o actualiza la fuente.',
  link: 'Este enlace no se puede reproducir. Prueba otra fuente o vuelve a intentarlo.',
  player: 'No se ha podido iniciar la reproducción.',
  no_guide: 'Esta fuente no ofrece una guía de programación.',
  invalid_guide: 'No se ha podido leer la guía de programación del proveedor.',
  browser: 'No se ha podido abrir el navegador.',
  update_network: 'No se pudo conectar con GitHub para buscar actualizaciones. Revisa tu conexión.',
  update_manifest: 'GitHub no ha devuelto una versión válida. Vuelve a intentarlo más tarde.',
  update_signature:
    'Se ha descartado la actualización porque su firma no es válida. Tu versión sigue intacta.',
  update_playing: 'Termina la reproducción antes de actualizar.',
  update_copies: 'Cierra las demás ventanas de HerreraTV antes de actualizar.',
  update_blocked:
    'Windows no ha permitido abrir el instalador. Descarga la versión nueva desde GitHub.',
  no_network: 'Este equipo no está conectado a una red local.',
  remote: 'No se ha podido abrir el puerto del mando en esa red.',
  cast: 'No se ha podido anunciar HerreraTV a la TV en esa red. Prueba otra red o reinicia la aplicación.',
  elevation: 'Has cancelado el permiso de administrador. No se ha cambiado nada.',
  firewall: 'Windows no ha podido aplicar los cambios. Sigue los pasos de «¿Qué hago?».',
  settings: 'No se ha podido abrir la configuración de Windows.',
  ffmpeg:
    'No se encuentra FFmpeg, que hace falta para enviar la pantalla a la TV. Reinstala HerreraTV.',
};
export function message(error: unknown) {
  return typeof error === 'string' && Object.hasOwn(messages, error)
    ? (messages[error] ?? 'Error')
    : 'No se pudo completar la operación. Vuelve a intentarlo.';
}
/** The same entry before choosing a source. */
export function unchosen(e: Entry): Entry {
  const rest = { ...e };
  delete rest.variant;
  delete rest.stream;
  delete rest.torrent;
  return rest;
}
export const mediaKey = (e: Entry) => e.kind + '-' + e.id;
export function time(seconds: number) {
  const n = Math.max(0, Math.floor(seconds));
  const part = (x: number) => String(x).padStart(2, '0');
  return (
    (n >= 3600 ? String(Math.floor(n / 3600)) + ':' : '') +
    part(Math.floor(n / 60) % 60) +
    ':' +
    part(n % 60)
  );
}
/** Closing credits count as watched. Keep in step with `FINISHED` in the desktop storage. */
export function finished({ position, duration }: Pick<Entry, 'position' | 'duration'>) {
  return duration > 0 && duration - position <= Math.max(5, Math.min(duration * 0.04, 300));
}
export function resumeAt(e: Entry) {
  return e.kind !== 'live' && e.position >= 5 && !finished(e) ? e.position : 0;
}
export function concealed(e: Entry) {
  return e.kind === 'episode' && preferences().spoilers && !finished(e);
}
export function visibleName(e: Entry) {
  return concealed(e) ? 'Episodio ' + String(e.episode ?? '') : e.title;
}
/** "T1 · E2", optionally followed by the episode title. */
export function episodeLabel(e: Entry, withTitle = true) {
  const parts = [];
  if (e.season !== null) parts.push('T' + String(e.season));
  if (e.episode !== null) parts.push('E' + String(e.episode));
  const number = parts.join(' · ');
  return withTitle && !concealed(e) && e.series
    ? [number, e.title].filter(Boolean).join('  ')
    : number;
}

export type Update =
  | { state: 'idle' | 'unsupported' | 'checking' | 'current' }
  | { state: 'waiting' | 'ready'; version: string }
  | { state: 'downloading'; version: string; received: number; total: number | null }
  | { state: 'failed'; error: string };

export interface Track {
  kind: 'audio' | 'sub';
  id: number;
  lang: string;
  title: string;
  selected: boolean;
}

export const api = {
  info: () => invoke<{ name: string; version: string }>('app_info'),
  updateStatus: () => invoke<Update>('update_status'),
  /** Remembers the choice until the application closes. Checks at once when enabled. */
  automaticUpdates: (enabled: boolean) => invoke<null>('automatic_updates', { enabled }),
  checkUpdate: () => invoke<null>('check_update'),
  installUpdate: () => invoke<null>('install_update'),
  openReleases: () => invoke<null>('open_releases'),
  searchCinemeta: (kind: string, name: string) =>
    invoke<Candidate[]>('search_cinemeta', { kind, name }),
  addonChoices: (addon: number, item: Entry, video: string) =>
    invoke<Choice[]>('addon_choices', { addon, kind: item.kind, media: item.id, video }),
  checkLink: (e: Entry) =>
    invoke<Reach>('check_link', {
      kind: e.kind,
      media: e.id,
      ...(e.stream ? { stream: e.stream } : { variant: e.variant }),
    }),
  inspectAddon: (url: string) => invoke<AddonInfo>('inspect_addon', { url }),
  accounts: () =>
    isTauri()
      ? invoke<Account[]>('accounts', {
          selected: Number(localStorage.getItem('selected-source')) || null,
        })
      : Promise.resolve([] as Account[]),
  activate: (id: number, active: boolean) => invoke<Account[]>('activate', { id, active }),
  connect: (name: string, source: Source | null, id?: number) =>
    invoke<Account>('connect', { id, name, source }),
  remove: (id: number) => invoke<null>('remove', { id }),
  pick: () => invoke<string | null>('pick_playlist'),
  subscription: (id: number) => invoke<Subscription>('subscription', { id }),
  browse: (id: number, { kind, category, query, offset, limit, filters }: Listing) => {
    const { safe, grouped } = preferences();
    const listing = {
      kind,
      category,
      query,
      offset,
      limit,
      filters: { safe, grouped, ...filters },
    };
    return invoke<Page>('browse', { id, listing });
  },
  facets: (id: number, kind: CatalogKind) =>
    invoke<Facets>('facets', { id, kind, safe: preferences().safe }),
  recommend: (id: number, day: number) =>
    invoke<Suggestion[]>('recommend', { id, language: preferences().language, day }),
  similar: (id: number, e: Entry) => invoke<Entry[]>('similar', { id, kind: e.kind, media: e.id }),
  variants: (id: number, e: Entry) =>
    invoke<Entry[]>('variants', { id, kind: e.kind, media: e.id }),
  categoryRows: (id: number, groups: [CatalogKind, string][]) =>
    invoke<Entry[][]>('category_rows', { id, groups, safe: preferences().safe }),
  title: (id: number, kind: CatalogKind, media: string, refresh = false) =>
    invoke<{ item: Entry; episodes: Entry[]; stremio: boolean }>('title_info', {
      id,
      kind,
      media,
      refresh,
    }),
  favorite: (id: number, e: Entry) =>
    invoke<null>('favorite', { id, kind: e.kind, media: e.id, value: !e.favorite }),
  progress: (id: number, e: Entry, position: number, duration: number) =>
    invoke<null>('progress', { id, kind: e.kind, media: e.id, position, duration }),
  watched: (id: number, e: Entry, value: boolean, season: number | null = null) =>
    invoke<null>('watched', { id, kind: e.kind, media: e.id, season, value }),
  dismiss: (id: number, e: Entry) => invoke<null>('dismiss', { id, kind: e.kind, media: e.id }),
  clearHistory: (id: number, scope: HistoryScope) => invoke<number>('clear_history', { id, scope }),
  refreshGuide: (id: number, wait: boolean) => invoke<number>('refresh_guide', { id, wait }),
  timetable: (id: number, media: string[], from: number, to: number) =>
    invoke<Timetable[]>('timetable', { id, media, from, to }),
  guideChannels: (query: string) => invoke<GuideChannel[]>('guide_channels', { query }),
  /** Tells whether the programmes are stored. Without a target the match is automatic again. */
  linkGuide: (id: number, e: Entry, target: Pick<GuideChannel, 'account' | 'channel'> | null) =>
    invoke<boolean>('link_guide', { id, media: e.id, target }),
  onAir: (id: number, media: string[]) =>
    invoke<{ id: string; items: Broadcast[] }[]>('on_air', { id, media }),
  schedule: (id: number, media: string, fetch: boolean) =>
    invoke<Broadcast[]>('schedule', { id, media, fetch }),
  play: (request: PlayRequest) => invoke<Entry[]>('play', { request }),
  probe: (id: number, e: Entry) => invoke<null>('probe', { id, kind: e.kind, media: e.id }),
  saveTracks: (id: number, e: Entry, audio: string, subtitles: string) =>
    invoke<null>('save_tracks', {
      id,
      kind: e.kind,
      media: e.id,
      audio,
      subtitles,
      ...(e.variant ? { variant: e.variant } : {}),
    }),
  openLink: (id: number, e: Entry, site: 'imdb' | 'tmdb' | 'trailer') =>
    invoke<null>('open_link', { id, kind: e.kind, media: e.id, site }),
  remoteStatus: () => invoke<RemoteStatus | null>('remote_status'),
  remoteStart: (address?: string) => invoke<RemoteStatus>('remote_start', { address }),
  remoteStop: () => invoke<RemoteStatus>('remote_stop'),
  remoteCode: () => invoke<RemoteStatus>('remote_code'),
  remoteRevoke: (id: number) => invoke<RemoteStatus>('remote_revoke', { id }),
  remotePlaying: (playing: RemotePlaying | null) => invoke<null>('remote_playing', { playing }),
  castStatus: () => invoke<CastStatus | null>('cast_status'),
  castStart: (address?: string) => invoke<CastStatus>('cast_start', { address }),
  castStop: () => invoke<CastStatus>('cast_stop'),
  castQuality: (quality: CastQuality) => invoke<CastStatus>('cast_quality', { quality }),
  networkHealth: () => invoke<NetworkHealth | null>('network_health'),
  networkFix: (fixes: NetworkFix[]) => invoke<NetworkHealth>('network_fix', { fixes }),
  openNetworkSettings: () => invoke<null>('open_network_settings'),
};
