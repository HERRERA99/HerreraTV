// SPDX-License-Identifier: GPL-3.0-or-later
import { dayName, floorStep, mark, slotAt, slots } from './timeline';

const at = (iso: string) => Date.parse(iso) / 1000;
const show = (start: string, stop: string, title = 'X') => ({
  start: at(start),
  stop: at(stop),
  title,
  description: null,
});
const travel = (name: string) => vi.stubEnv('TZ', name);
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Cells of a channel', () => {
  const from = at('2026-12-14T18:00Z');
  const to = at('2026-12-15T00:00Z');
  const spans = (items: ReturnType<typeof show>[]) =>
    slots(items, from, to).map((s) => [
      (s.start - from) / 60,
      (s.stop - from) / 60,
      s.programme?.title ?? null,
    ]);

  it('fills a channel without listings with cells the keys can cross', () => {
    expect(spans([])).toEqual([
      [0, 120, null],
      [120, 240, null],
      [240, 360, null],
    ]);
  });

  it('shows the holes, ignores short pauses and cuts programmes at the edges', () => {
    expect(
      spans([
        show('2026-12-14T17:00Z', '2026-12-14T18:30Z', 'A'),
        show('2026-12-14T18:33Z', '2026-12-14T19:00Z', 'B'),
        // Overlaps the previous one.
        show('2026-12-14T18:50Z', '2026-12-14T19:10Z', 'C'),
        show('2026-12-14T21:00Z', '2026-12-15T02:00Z', 'D'),
      ]),
    ).toEqual([
      [0, 30, 'A'],
      [33, 60, 'B'],
      [60, 70, 'C'],
      [70, 180, null],
      [180, 360, 'D'],
    ]);
  });

  it('splits long holes without leaving slivers', () => {
    expect(
      spans([
        show('2026-12-14T18:00Z', '2026-12-14T19:30Z', 'A'),
        show('2026-12-14T23:40Z', '2026-12-15T00:00Z', 'B'),
      ]),
    ).toEqual([
      [0, 90, 'A'],
      [90, 240, null],
      [240, 340, null],
      [340, 360, 'B'],
    ]);
  });

  it('finds the cell at an instant, also during a pause', () => {
    const list = slots(
      [
        show('2026-12-14T18:00Z', '2026-12-14T18:30Z'),
        show('2026-12-14T18:33Z', '2026-12-14T19:00Z'),
      ],
      from,
      to,
    );
    expect(slotAt(list, from - 60)).toBe(0);
    expect(slotAt(list, at('2026-12-14T18:31Z'))).toBe(0);
    expect(slotAt(list, at('2026-12-14T18:33Z'))).toBe(1);
    expect(slotAt(list, to + 60)).toBe(list.length - 1);
  });
});

describe('Labels in the time zone of the device', () => {
  const marks = (start: string, count: number) =>
    Array.from({ length: count }, (_, i) => mark(at(start) + i * 1800));

  it('marks the repeated hour in autumn and skips the missing one in spring', () => {
    travel('Europe/Madrid');
    expect(marks('2026-10-25T01:30+02:00', 7)).toEqual([
      '01:30',
      '02:00',
      '02:30',
      '02:00 bis',
      '02:30 bis',
      '03:00',
      '03:30',
    ]);
    expect(marks('2027-03-28T01:00+01:00', 4)).toEqual(['01:00', '01:30', '03:00', '03:30']);
  });

  it('keeps real durations in a programme that crosses the change', () => {
    travel('Europe/Madrid');
    const from = at('2026-10-24T22:00Z');
    const [first, film] = slots(
      [show('2026-10-25T01:30+02:00', '2026-10-25T03:00+01:00')],
      from,
      from + 6 * 3600,
    );
    expect(first?.programme).toBeNull();
    // From 01:30 to 03:00 on the clock, but two and a half hours long.
    expect(film && film.stop - film.start).toBe(2.5 * 3600);
  });

  it('names calendar days, not spans of 24 hours', () => {
    travel('Europe/Madrid');
    const now = at('2026-10-25T00:10+02:00');
    expect(dayName(at('2026-10-25T23:50+01:00'), now)).toBe('Hoy');
    expect(dayName(at('2026-10-26T00:00+01:00'), now)).toBe('Mañana');
    expect(dayName(at('2026-10-24T23:59+02:00'), now)).toBe('Ayer');
    expect(dayName(at('2026-10-28T12:00+01:00'), now)).toMatch(/mié.*28/);
  });

  it('aligns the axis with local half hours', () => {
    travel('Asia/Kathmandu');
    expect(mark(floorStep(at('2026-12-14T18:50Z')))).toBe('00:30');
    travel('America/Caracas');
    expect(mark(floorStep(at('2026-12-14T18:50Z')))).toBe('14:30');
  });
});
