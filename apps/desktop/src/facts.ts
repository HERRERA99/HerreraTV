// SPDX-License-Identifier: GPL-3.0-or-later
// Turns the metadata of a title, written by many providers, into readable Spanish.
import type { Entry, Metadata } from './api';
import { decimal, megabits, quality } from './labels';
import { normalize, placeName } from './languages';

export type Fact = [name: string, value: string];
const join = (...values: (string | undefined | false)[]) => values.filter(Boolean).join(' · ');
const positive = (value: string | undefined) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const codecs: Record<string, string> = {
  h264: 'H.264',
  hevc: 'H.265 (HEVC)',
  av1: 'AV1',
  vp9: 'VP9',
  mpeg2video: 'MPEG-2',
  mpeg4: 'MPEG-4',
  aac: 'AAC',
  aac_latm: 'AAC',
  ac3: 'Dolby Digital',
  eac3: 'Dolby Digital Plus',
  truehd: 'Dolby TrueHD',
  dts: 'DTS',
  mp3: 'MP3',
  mp2: 'MP2',
  opus: 'Opus',
  flac: 'FLAC',
};
export const codec = (name: string | undefined) =>
  name ? (codecs[name.toLowerCase()] ?? name.toUpperCase()) : '';

/** "5.1", "Estéreo" or "Mono" from a layout or a number of channels. */
export function speakers(layout: string | undefined, count?: string) {
  const raw = (layout ?? '').replace(/\(.*\)/, '').toLowerCase();
  if (/^\d\.\d/.test(raw)) return raw === '2.0' ? 'Estéreo' : raw;
  const n = raw === 'stereo' ? 2 : raw === 'mono' ? 1 : positive(count);
  const names: Record<number, string> = { 1: 'Mono', 2: 'Estéreo', 6: '5.1', 8: '7.1' };
  return n ? (names[n] ?? String(n) + ' canales') : '';
}

/** Dynamic range from the transfer curve. Standard range has no name. */
export function range(transfer: string | undefined, dolby?: string) {
  if (dolby) return 'Dolby Vision';
  const t = (transfer ?? '').toLowerCase();
  if (t === 'smpte2084' || t === 'pq') return 'HDR10';
  return t === 'arib-std-b67' || t === 'hlg' ? 'HLG' : '';
}

/** Frames per second from "24000/1001" or "25". */
export function rate(value: string | undefined) {
  const [top, bottom] = (value ?? '').split('/').map(Number);
  const n = (top ?? 0) / (bottom ?? 1);
  return Number.isFinite(n) && n >= 1 && n <= 300 ? decimal(n, 2) + ' fps' : '';
}

export function seconds(e: Entry) {
  const m = e.metadata ?? {};
  const parts = m.duration?.split(':').map(Number);
  const clock = parts?.length === 3 ? parts.reduce((n, x) => n * 60 + x, 0) : 0;
  return positive(m.seconds) || positive(String(clock)) || positive(m.runtime) * 60 || e.duration;
}

/** "1 h 40 min". Falls back to the provider's own text. */
export function runtime(e: Entry) {
  const total = seconds(e);
  if (total <= 1) return e.metadata?.duration ?? e.metadata?.runtime ?? '';
  if (total < 60) return String(Math.floor(total)) + ' s';
  const minutes = Math.round(total / 60);
  return [
    minutes >= 60 && String(Math.floor(minutes / 60)) + ' h',
    minutes % 60 > 0 && String(minutes % 60) + ' min',
  ]
    .filter(Boolean)
    .join(' ');
}

export function date(value: string | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return value ?? '';
  const parsed = new Date(value.slice(0, 10) + 'T12:00:00');
  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString('es-ES', { dateStyle: 'long' });
}

const states: Record<string, string> = {
  'returning series': 'En emisión',
  ended: 'Finalizada',
  canceled: 'Cancelada',
  cancelled: 'Cancelada',
  released: 'Estrenada',
  'post production': 'En posproducción',
  'in production': 'En producción',
};

/** Two-letter codes become names. Anything else stays as written. */
const places = (value: string | undefined) =>
  value
    ?.split(/,\s*/)
    .map((part) => (/^[A-Z]{2}$/.test(part) ? placeName(part) : part))
    .join(', ');
const tongues = (value: string | undefined) =>
  value
    ?.split(/,\s*/)
    .map((part) => (/^[a-zA-Z]{2,3}$/.test(part) ? placeName(normalize(part)) : part))
    .join(', ');

export function weight(bytes: number) {
  return bytes >= 1e9 ? decimal(bytes / 1e9) + ' GB' : decimal(bytes / 1e6, 0) + ' MB';
}
function size(e: Entry): Fact | null {
  const m = e.metadata ?? {};
  if (m.size) {
    const bytes = positive(m.size);
    return ['Tamaño', bytes > 1e6 ? weight(bytes) : m.size];
  }
  const bytes = ((positive(m.bitrate) * 1000) / 8) * seconds(e);
  return bytes > 1e6 ? ['Tamaño aproximado', weight(bytes)] : null;
}

export function picture(m: Metadata) {
  const depth = /p(10|12)/.exec(m.pixels ?? '')?.[1];
  return join(
    m.width && m.height && m.width + ' × ' + m.height,
    codec(m.video),
    range(m.transfer, m.dolbyVision),
    depth && depth + ' bits',
  );
}
export const sound = (m: Metadata) => join(codec(m.audio), speakers(m.layout, m.channels));

/** Short labels for the top of the page and the episode list. */
export function badges(e: Entry) {
  const m = e.metadata ?? {};
  const around = speakers(m.layout, m.channels);
  return [
    quality(e.height),
    range(m.transfer, m.dolbyVision),
    ['5.1', '7.1'].includes(around) && around,
  ].filter((v): v is string => !!v);
}

const list = (facts: (Fact | null | [string, string | undefined | false])[]) =>
  facts.filter((f): f is Fact => !!f?.[1]);

export function about(e: Entry): Fact[] {
  const m = e.metadata ?? {};
  return list([
    ['Título original', m.original !== e.title && m.original],
    ['Estreno', date(m.released) || (e.year ? String(e.year) : '')],
    ['Géneros', m.genre],
    ['Duración', runtime(e) && runtime(e) + (e.kind === 'series' ? ' por episodio' : '')],
    ['País', places(m.country)],
    ['Idioma original', tongues(m.language)],
    ['Estado', m.status && (states[m.status.toLowerCase()] ?? m.status)],
    ['Clasificación', m.age],
    ['Productora', m.studio],
    ['Premios', m.awards],
    [
      'Valoración',
      !!e.rating &&
        decimal(e.rating) +
          ' de 10' +
          (positive(m.votes) ? ` (${positive(m.votes).toLocaleString('es-ES')} votos)` : ''),
    ],
    ['Categoría', e.category],
  ]);
}

export function technical(e: Entry): Fact[] {
  const m = e.metadata ?? {};
  const bits = positive(m.videoBitrate);
  return list([
    ['Calidad', quality(e.height) || m.quality],
    ['Resolución', m.width && m.height && m.width + ' × ' + m.height],
    ['Formato de imagen', m.aspect?.replace(':', ' : ')],
    ['Vídeo', join(codec(m.video), m.profile && 'perfil ' + m.profile)],
    ['Rango dinámico', range(m.transfer, m.dolbyVision) || (m.video && 'Estándar (SDR)')],
    ['Color', /p(10|12)/.exec(m.pixels ?? '')?.[1] && 'De 10 bits o más'],
    ['Imágenes por segundo', rate(m.frames)],
    ['Audio', sound(m)],
    ['Muestreo', positive(m.sampleRate) > 0 && decimal(positive(m.sampleRate) / 1000) + ' kHz'],
    ['Bitrate de vídeo', bits > 1000 && megabits(bits)],
    ['Bitrate total', positive(m.bitrate) > 0 && megabits(positive(m.bitrate) * 1000)],
    size(e),
    ['Contenedor', m.format?.toUpperCase()],
    ['Nombre en la fuente', e.label !== e.title && e.label],
  ]);
}

/** People by role. A name opens everything they take part in. */
export function people(e: Entry): [string, string[]][] {
  const m = e.metadata ?? {};
  const names = (value: string | undefined, limit: number) =>
    [...new Set((value ?? '').split(/[,;/]\s*/).map((n) => n.trim()))]
      .filter((n) => n.length > 1 && n.length < 60)
      .slice(0, limit);
  return (
    [
      ['Dirección', names(m.director, 6)],
      ['Creación', names(m.creator, 6)],
      ['Guion', names(m.writer, 6)],
      ['Reparto', names(m.cast, 24)],
    ] as [string, string[]][]
  ).filter(([, found]) => found.length);
}
