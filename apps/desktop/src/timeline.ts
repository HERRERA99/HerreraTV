// SPDX-License-Identifier: GPL-3.0-or-later
// Time axis of the guide grid. Positions come from Unix seconds and only labels use the time
// zone of the device, so days with a clock change need no special case.
import type { Broadcast } from './api';
import { clock } from './labels';

const hour = 3600;
/** Distance between the marks of the axis. */
export const step = hour / 2;
/** Range stored by the importer, around now. */
export const before = 3 * hour;
export const after = 36 * hour;
/** Shorter pauses between programmes are not worth a stop. */
const pause = 5 * 60;
/** Usual length of an empty cell, so the keys can cross a channel without listings. */
const blank = 2 * hour;

/** Last local half hour. Some time zones are 45 minutes away from UTC. */
export function floorStep(seconds: number) {
  const offset = new Date(seconds * 1000).getTimezoneOffset() * 60;
  return Math.floor((seconds - offset) / step) * step + offset;
}

export interface Slot {
  start: number;
  stop: number;
  /** Null when nothing is listed. */
  programme: Broadcast | null;
}

/** Programmes in order and the holes between them, cut to the range. */
export function slots(items: Broadcast[], from: number, to: number): Slot[] {
  const list: Slot[] = [];
  const fill = (start: number, stop: number) => {
    if (stop - start < pause) return;
    for (let at = start; at < stop;) {
      // Cells end at the same times on every row, except to avoid slivers.
      let end = from + (Math.floor((at - from) / blank) + 1) * blank;
      if (end - at < hour) end += blank;
      if (stop - at <= blank || stop - end < hour) end = stop;
      list.push({ start: at, stop: end, programme: null });
      at = end;
    }
  };
  let at = from;
  for (const programme of items) {
    const start = Math.max(at, programme.start);
    const stop = Math.min(to, programme.stop);
    if (start >= stop) continue;
    fill(at, start);
    list.push({ start, stop, programme });
    at = stop;
  }
  fill(at, to);
  return list;
}

/** Cell at an instant, or the last one before a pause. */
export function slotAt(list: Slot[], at: number) {
  const next = list.findIndex((s) => s.start > at);
  return Math.max(0, (next < 0 ? list.length : next) - 1);
}

/** Local time. The hour repeated when the clocks go back is marked. */
export function mark(at: number) {
  const label = clock(at);
  const repeated = [step, hour].some((shift) => clock(at - shift) === label);
  return label + (repeated ? ' bis' : '');
}

/** "Hoy", "Mañana", "Ayer" or a short date. */
export function dayName(at: number, now: number) {
  const date = new Date(at * 1000);
  const today = new Date(now * 1000);
  for (const [days, name] of [
    [-1, 'Ayer'],
    [0, 'Hoy'],
    [1, 'Mañana'],
  ] as const) {
    // Calendar days, because a day can have 23 or 25 hours.
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
    if (day.toDateString() === date.toDateString()) return name;
  }
  return date.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' });
}
