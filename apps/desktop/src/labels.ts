// SPDX-License-Identifier: GPL-3.0-or-later
// Spanish names for the values shared by the catalog, the title page and the player.
import { normalize, placeName } from './languages';
import type { Entry, Sort, Track } from './api';

const genres: Record<string, string> = {
  accion: 'Acción',
  aventura: 'Aventura',
  animacion: 'Animación',
  biografia: 'Biografía',
  belico: 'Bélico',
  'ciencia-ficcion': 'Ciencia ficción',
  comedia: 'Comedia',
  crimen: 'Crimen',
  deporte: 'Deporte',
  documental: 'Documental',
  drama: 'Drama',
  familia: 'Familia',
  fantasia: 'Fantasía',
  historia: 'Historia',
  misterio: 'Misterio',
  musica: 'Música',
  reality: 'Reality y concursos',
  romance: 'Romance',
  suspense: 'Suspense',
  telenovela: 'Telenovela',
  terror: 'Terror',
  western: 'Wéstern',
};
export const genreName = (key: string) => genres[key] ?? key;

export const sorts: [Sort, string][] = [
  ['', 'Orden de la fuente'],
  ['added', 'Añadidos hace poco'],
  ['rating', 'Mejor valorados'],
  ['year', 'Estreno más reciente'],
  ['year-asc', 'Estreno más antiguo'],
  ['title', 'Título, de la A a la Z'],
  ['title-desc', 'Título, de la Z a la A'],
];

/** Commercial name of a vertical resolution. */
export function quality(height: number | null) {
  if (!height) return '';
  return height >= 2160 ? '4K' : height >= 1080 ? 'Full HD' : height >= 720 ? 'HD' : 'SD';
}

export const decimal = (n: number, digits = 1) =>
  n.toLocaleString('es-ES', { maximumFractionDigits: digits });

/** Megabits per second from bits per second. */
export const megabits = (bits: number) => decimal(bits / 1e6, bits < 1e6 ? 2 : 1) + ' Mb/s';

/** Local time, such as 09:30. The guide formats hundreds per frame, too many for `Intl`. */
export function clock(seconds: number) {
  const date = new Date(seconds * 1000);
  return [date.getHours(), date.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
}

/** "Hoy", "Ayer" or a date, from Unix milliseconds. */
export function day(milliseconds: number) {
  const date = new Date(milliseconds);
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const days = Math.ceil((midnight.getTime() - milliseconds) / 86_400_000);
  if (days <= 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  return date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    ...(date.getFullYear() === midnight.getFullYear() ? {} : { year: 'numeric' }),
  });
}

/** Minutes left, such as "Quedan 12 min". */
export function remaining(e: Entry) {
  const minutes = Math.ceil((e.duration - e.position) / 60);
  const long = minutes >= 60 ? String(Math.floor(minutes / 60)) + ' h ' : '';
  const rest = minutes % 60;
  return (
    (minutes === 1 ? 'Queda ' : 'Quedan ') +
    long +
    (rest || !long ? String(rest) + ' min' : '')
  ).trim();
}

export function trackName({ lang, title }: Track, index: number) {
  const code = normalize(lang);
  const name = code ? placeName(code) : '';
  if (name && title && !title.toLowerCase().includes(name.toLowerCase()))
    return name + ' · ' + title;
  return title || name || 'Pista ' + String(index + 1);
}
