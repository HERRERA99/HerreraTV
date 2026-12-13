// SPDX-License-Identifier: GPL-3.0-or-later
import { invoke, isTauri } from '@tauri-apps/api/core';

export type SourceKind = 'xtream' | 'url' | 'file';
export interface Source {
  kind: SourceKind;
  url: string;
  username: string;
  password: string;
}
export interface Account {
  id: number;
  name: string;
  kind: SourceKind;
  updated: number;
  live: number;
  movie: number;
  series: number;
}
export type MediaKind = 'live' | 'movie' | 'series' | 'episode';
export type Filter = Exclude<MediaKind, 'episode'> | 'favorites' | 'recent' | '';
export interface Entry {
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
}
export interface Page {
  items: Entry[];
  total: number;
  categories: string[];
}
export interface Listing {
  kind: Filter;
  category: string;
  query: string;
  offset: number;
  limit: number;
}
export const types = {
  live: 'En directo',
  movie: 'Películas',
  series: 'Series',
  episode: 'Episodios',
  favorites: 'Mi lista',
  recent: 'Historial',
  '': 'Buscar',
};
export const sources = { xtream: 'Xtream Codes', url: 'URL M3U', file: 'Archivo M3U' };

const messages: Record<string, string> = {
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
  busy: 'Hay una actualización en curso. Espera a que termine.',
  runtime: 'No se encuentra libmpv. Ejecuta scripts/prepare-player.ps1 y vuelve a intentarlo.',
  source: 'La emisión no está disponible. Prueba otro canal o actualiza la fuente.',
  player: 'No se ha podido iniciar la reproducción.',
};
export function message(error: unknown) {
  return typeof error === 'string' && Object.hasOwn(messages, error)
    ? (messages[error] ?? 'Error')
    : 'No se pudo completar la operación. Vuelve a intentarlo.';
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
export function resumeAt(e: Entry) {
  return e.kind !== 'live' && e.position >= 5 && e.duration - e.position > 5 ? e.position : 0;
}
/** "T1 · E2", optionally followed by the episode title. */
export function episodeLabel(e: Entry, withTitle = true) {
  const parts = [];
  if (e.season !== null) parts.push('T' + String(e.season));
  if (e.episode !== null) parts.push('E' + String(e.episode));
  const number = parts.join(' · ');
  return withTitle && e.series ? [number, e.title].filter(Boolean).join('  ') : number;
}

export interface Track {
  kind: 'audio' | 'sub';
  id: number;
  lang: string;
  title: string;
  selected: boolean;
}
const languages = new Intl.DisplayNames(['es'], { type: 'language', fallback: 'none' });
// ISO 639-2 bibliographic codes used by Matroska have no canonical BCP 47 form.
const aliases: Record<string, string> = { ger: 'de', fre: 'fr', dut: 'nl', chi: 'zh', gre: 'el' };
export function trackName({ lang, title }: Track, index: number) {
  let name = '';
  try {
    if (lang && lang !== 'und') name = languages.of(aliases[lang] ?? lang) ?? lang;
  } catch {
    name = lang;
  }
  name = name.charAt(0).toUpperCase() + name.slice(1);
  if (name && title && !title.toLowerCase().includes(name.toLowerCase()))
    return name + ' · ' + title;
  return title || name || 'Pista ' + String(index + 1);
}

export const api = {
  accounts: () => (isTauri() ? invoke<Account[]>('accounts') : Promise.resolve([] as Account[])),
  connect: (name: string, source: Source | null, id?: number) =>
    invoke<Account>('connect', { id, name, source }),
  remove: (id: number) => invoke<null>('remove', { id }),
  pick: () => invoke<string | null>('pick_playlist'),
  browse: (id: number, listing: Listing) => invoke<Page>('browse', { id, ...listing }),
  episodes: (id: number, series: string, refresh = false) =>
    invoke<Entry[]>('episodes', { id, series, refresh }),
  favorite: (id: number, e: Entry) =>
    invoke<null>('favorite', { id, kind: e.kind, media: e.id, value: !e.favorite }),
  progress: (id: number, e: Entry, position: number, duration: number) =>
    invoke<null>('progress', { id, kind: e.kind, media: e.id, position, duration }),
};
