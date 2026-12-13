// SPDX-License-Identifier: GPL-3.0-or-later
// State published by the native player, and what it says about the stream.
import type { Track } from './api';

/** Measurements of the stream. Zero or empty means unknown. */
export interface Stats {
  /** Received bytes per second. */
  speed: number;
  /** Seconds ready to play. */
  buffer: number;
  /** Bytes ready to play. */
  stored: number;
  /** Estimated bytes received in this session. */
  received: number;
  /** Bits per second. */
  videoBitrate: number;
  audioBitrate: number;
  video: string;
  audio: string;
  channels: string;
  sampleRate: number;
  format: string;
  /** Hardware decoder, or empty when the processor decodes. */
  decoder: string;
  transfer: string;
  frames: number;
  shown: number;
  dropped: number;
  /** Audio and video difference in seconds. */
  sync: number;
  /** Buffering pauses on the current source. */
  pauses: number;
  /** Seconds since the current source opened. */
  uptime: number;
}

export interface Status {
  state: 'loading' | 'playing' | 'paused' | 'ended' | 'error' | 'reconnecting';
  volume: number;
  muted: boolean;
  fullscreen: boolean;
  seekable: boolean;
  fill: boolean;
  speed: number;
  position: number;
  duration: number;
  buffered: number;
  retries: number;
  width: number;
  height: number;
  error: string | null;
  tracks: Track[];
  /** Position of the current source in the list returned on opening. */
  source: number;
  sources: number;
  switches: number;
  reason: string | null;
  stats: Stats;
}

export type Health = 'good' | 'fair' | 'poor' | 'unknown';

/** Overall state of the stream, with the reason in plain words. */
export function diagnose(status: Status | null, live: boolean): { health: Health; text: string } {
  if (!status || status.state === 'ended' || status.state === 'error')
    return { health: 'unknown', text: 'Sin datos' };
  const { speed, buffer, videoBitrate, audioBitrate, pauses, dropped, uptime } = status.stats;
  if (status.state === 'reconnecting') return { health: 'poor', text: 'Recuperando la conexión' };
  if (status.state === 'loading')
    return uptime > 8
      ? { health: 'poor', text: 'La fuente no envía datos' }
      : { health: 'unknown', text: 'Cargando' };
  if (status.state === 'paused') return { health: 'good', text: 'En pausa' };
  const needed = (videoBitrate + audioBitrate) / 8;
  if (buffer < 1 && uptime > 5) return { health: 'poor', text: 'Reserva casi vacía' };
  if (pauses >= 2) return { health: 'poor', text: 'Se corta con frecuencia' };
  // Downloads stop on purpose while there is plenty in store.
  if (buffer < 4 && needed > 0 && speed < needed * 0.9)
    return { health: 'fair', text: 'La conexión va justa' };
  if (pauses === 1) return { health: 'fair', text: 'Ha habido un corte' };
  if (uptime > 10 && dropped / uptime > 1)
    return { health: 'fair', text: 'El equipo pierde imágenes' };
  return { health: 'good', text: live ? 'Emisión estable' : 'Reproducción estable' };
}

const reasons: Record<string, string> = {
  lost: 'La fuente se ha cortado',
  stalled: 'La fuente se ha parado',
  unstable: 'La fuente se cortaba demasiado',
  draining: 'La fuente iba a pararse',
};
/** Notice after changing to another source. */
export function switched(status: Status, label: string) {
  const why = reasons[status.reason ?? ''];
  const now = 'fuente ' + String(status.source + 1) + ' de ' + String(status.sources);
  return (why ? why + '. Ahora: ' : 'Ahora: ') + now + (label ? ' · ' + label : '');
}
