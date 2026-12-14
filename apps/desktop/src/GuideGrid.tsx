// SPDX-License-Identifier: GPL-3.0-or-later
// Programme guide: a grid of channels by time, with only the cells near the viewport mounted.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { CalendarCog, Clock, Play, Search } from 'lucide-react';
import type { Entry, Timetable } from './api';
import { Logo } from './Channels';
import { batch, favorites, useDirectory, usePages, type Choose, type Matches } from './directory';
import { useNow, useTimetable } from './guide';
import { MatchDialog } from './MatchDialog';
import {
  after,
  before,
  dayName,
  floorStep,
  mark,
  slotAt,
  slots,
  step,
  type Slot,
} from './timeline';
import './guide-grid.css';

/** Sizes in pixels. The first two are also in guide-grid.css. */
const ROW = 64;
const HEAD = 38;
const STATION = 216;
const HOUR = 240;
/** Cells mounted outside the viewport. */
const MARGIN = 3;

const range = (s: Pick<Slot, 'start' | 'stop'>) => mark(s.start) + ' – ' + mark(s.stop);

const title = (slot: Slot, data: Timetable | undefined) =>
  slot.programme?.title ?? (data ? 'Sin programación' : 'Cargando…');

function Summary({
  item,
  slot,
  data,
  now,
}: {
  item: Entry;
  slot: Slot;
  /** Undefined while it loads. */
  data: Timetable | undefined;
  now: number;
}) {
  const { programme } = slot;
  const guide = data?.guide;
  // A programme cut by the edge of the grid keeps its real times here.
  const times = programme ?? slot;
  const live = times.start <= now && times.stop > now;
  return (
    <div className="summary">
      <h3>{title(slot, data)}</h3>
      <small>
        <b>{item.title}</b> · {dayName(times.start, now)}, {range(times)}
        {live && programme && ' · En emisión'}
        {guide && (
          <>
            {' '}
            · Guía: {guide.name} ({guide.source}){guide.manual && ' · Corregida'}
          </>
        )}
      </small>
      <p>
        {programme
          ? programme.description
          : data && guide && !guide.active
            ? 'La fuente de esta guía está desactivada.'
            : data && 'No hay programas para esta hora. Puedes ver el canal igualmente.'}
      </p>
    </div>
  );
}

function Grid({
  matches,
  revision,
  active,
  play,
}: {
  matches: Matches;
  revision: number;
  active: boolean;
  play: Choose;
}) {
  const { account, directory, first } = matches;
  const node = useRef<HTMLDivElement>(null);
  const id = useId();
  const now = useNow();
  const [origin] = useState(() => floorStep(Date.now() / 1000) - before);
  const end = floorStep(now) + after;
  const x = (at: number) => ((at - origin) / 3600) * HOUR;
  const [view, scroll] = useState({ top: 0, left: 0, width: 1000, height: 540 });
  const [cursor, move] = useState(0);
  // Null follows the clock, so the selection stays on what is on air.
  const [moment, seek] = useState<number | null>(null);
  const [correcting, correct] = useState<Entry | null>(null);

  const count = first.total;
  const row = Math.min(count - 1, cursor);
  const top = Math.max(0, Math.floor(view.top / ROW) - MARGIN);
  const bottom = Math.min(count, Math.ceil((view.top + view.height - HEAD) / ROW) + MARGIN);
  const pages = usePages(matches, [top, bottom], row);
  const visible: string[] = [];
  for (let i = top; i < bottom; i++) {
    const channel = pages.at(i).item;
    if (channel) visible.push(channel.id);
  }
  // The selection keeps its details when the wheel moves it off screen.
  const chosen = pages.at(row).item;
  if (chosen && (row < top || row >= bottom)) visible.push(chosen.id);
  const { rows, failure, retry } = useTimetable(account, visible, origin, revision);
  const line = (i: number) => {
    const { item } = pages.at(i);
    const data = item && rows.get(item.id);
    return { item, data, cells: slots(data?.items ?? [], origin, end) };
  };
  const at = moment ?? now;
  const focused = line(row);
  const cell = slotAt(focused.cells, at);
  const selected = focused.cells[cell];

  function sync() {
    const el = node.current;
    if (!el) return;
    scroll({
      top: el.scrollTop,
      left: el.scrollLeft,
      width: el.clientWidth || 1000,
      height: el.clientHeight || 540,
    });
  }
  function toNow() {
    seek(null);
    if (node.current) node.current.scrollLeft = x(floorStep(now)) - HOUR / 4;
    sync();
  }
  useEffect(() => {
    const el = node.current;
    if (!el) return;
    el.scrollLeft = (before / 3600) * HOUR - HOUR / 4;
    sync();
    // Coming from the sidebar the keys go straight to the grid, but never while typing.
    if (document.activeElement?.closest('nav')) el.focus({ preventScroll: true });
    if (typeof ResizeObserver === 'undefined') return;
    const watcher = new ResizeObserver(sync);
    watcher.observe(el);
    return () => {
      watcher.disconnect();
    };
  }, []);
  // The player makes the page inert, which drops the focus.
  const away = useRef(false);
  useEffect(() => {
    if (!active) away.current = true;
    else if (away.current) {
      away.current = false;
      node.current?.focus({ preventScroll: true });
    }
  }, [active]);

  /** Scroll as little as possible. A long programme only needs its beginning on screen. */
  function reveal(i: number, slot: Slot | undefined, vertical: boolean) {
    const el = node.current;
    if (!el) return;
    const y = i * ROW;
    const height = view.height - HEAD;
    if (y < el.scrollTop) el.scrollTop = y;
    else if (y + ROW > el.scrollTop + height) el.scrollTop = y + ROW - height;
    if (slot) {
      const width = view.width - STATION;
      const [start, stop] = [x(slot.start), x(slot.stop)];
      const shown = Math.min(stop, el.scrollLeft + width) - Math.max(start, el.scrollLeft);
      if (!vertical || shown < Math.min(60, stop - start)) {
        let left = el.scrollLeft;
        if (stop > left + width) left = stop - width + 24;
        if (start < left) left = start - 24;
        el.scrollLeft = Math.max(0, left);
      }
    }
    sync();
  }
  function goRow(i: number) {
    const next = Math.max(0, Math.min(count - 1, i));
    move(next);
    const { cells } = line(next);
    reveal(next, cells[slotAt(cells, at)], true);
  }
  function goCell(i: number) {
    const slot = focused.cells[Math.max(0, Math.min(focused.cells.length - 1, i))];
    if (!slot) return;
    seek(slot.start <= now && slot.stop > now ? null : slot.start);
    reveal(row, slot, false);
  }
  function tune(i: number) {
    const { item, items, offset } = pages.at(i);
    if (item && items) play(item, items, { ...directory, offset, limit: batch, total: count });
  }
  function key(e: KeyboardEvent) {
    if (e.altKey || e.metaKey) return;
    const page = Math.max(1, Math.floor((view.height - HEAD) / ROW) - 1);
    const actions: Partial<Record<string, () => void>> = e.ctrlKey
      ? {
          Home: () => {
            goRow(0);
          },
          End: () => {
            goRow(count - 1);
          },
        }
      : {
          ArrowUp: () => {
            goRow(row - 1);
          },
          ArrowDown: () => {
            goRow(row + 1);
          },
          PageUp: () => {
            goRow(row - page);
          },
          PageDown: () => {
            goRow(row + page);
          },
          ArrowLeft: () => {
            goCell(cell - 1);
          },
          ArrowRight: () => {
            goCell(cell + 1);
          },
          Home: toNow,
          End: () => {
            goCell(focused.cells.length - 1);
          },
          Enter: () => {
            tune(row);
          },
          ' ': () => {
            tune(row);
          },
          c: () => {
            if (focused.item) correct(focused.item);
          },
        };
    const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    action();
  }

  const left = origin + (view.left / HOUR) * 3600;
  const right = left + ((view.width - STATION) / HOUR) * 3600;
  const near = (s: Pick<Slot, 'start' | 'stop'>) => s.stop > left - 3600 && s.start < right + 3600;
  const marks = [];
  for (
    let t = origin + Math.max(0, Math.floor((left - origin) / step) - 2) * step;
    t < Math.min(end, right + 3600);
    t += step
  )
    marks.push(t);
  const cellId = (i: number, slot: Slot) => id + String(i) + '-' + String(slot.start);
  const reachable = row >= top && row < bottom && selected && near(selected);
  const trouble = pages.failure || failure;

  return (
    <>
      <div className="selection">
        {focused.item && selected && (
          <Summary item={focused.item} slot={selected} data={focused.data} now={now} />
        )}
        <div className="actions">
          <button
            className="primary"
            disabled={!focused.item}
            onClick={() => {
              tune(row);
            }}
          >
            <Play size={17} fill="currentColor" />
            Ver canal
          </button>
          <button
            disabled={!focused.item}
            title="Corregir guía (C)"
            onClick={() => {
              if (focused.item) correct(focused.item);
            }}
          >
            <CalendarCog size={17} />
            Corregir guía
          </button>
          <button title="Ir a ahora (Inicio)" onClick={toNow}>
            <Clock size={17} />
            Ahora
          </button>
        </div>
      </div>
      {trouble && (
        <button
          onClick={() => {
            pages.retry();
            retry();
          }}
        >
          {trouble} Reintentar
        </button>
      )}
      <div
        ref={node}
        className="grid"
        role="grid"
        tabIndex={0}
        aria-label="Guía de programación"
        aria-rowcount={count}
        aria-activedescendant={reachable ? cellId(row, selected) : undefined}
        onScroll={sync}
        onKeyDown={key}
      >
        <div
          className="canvas"
          role="presentation"
          style={{ width: STATION + x(end), height: HEAD + count * ROW }}
        >
          <div className="axis" aria-hidden>
            <b>{dayName(left, now)}</b>
            {marks.map((t) => (
              <time key={t} style={{ left: STATION + x(t) }}>
                {mark(t)}
              </time>
            ))}
            <i style={{ left: STATION + x(now) }} />
          </div>
          <i className="present" aria-hidden style={{ left: STATION + x(now) }} />
          {Array.from({ length: Math.max(0, bottom - top) }, (_, k) => {
            const i = top + k;
            const { item, data, cells } = line(i);
            return (
              <div
                key={i}
                role="row"
                aria-rowindex={i + 1}
                className={i === row ? 'lane current' : 'lane'}
                style={{ top: HEAD + i * ROW }}
              >
                <div
                  role="rowheader"
                  title={item && 'Ver ' + item.title}
                  onClick={() => {
                    move(i);
                    tune(i);
                  }}
                >
                  {item ? (
                    <>
                      <Logo item={item} />
                      <strong>{item.title}</strong>
                    </>
                  ) : (
                    <small>Cargando…</small>
                  )}
                </div>
                {cells.filter(near).map((slot) => {
                  const { programme } = slot;
                  const name = title(slot, data);
                  const chosen = i === row && slot.start === selected?.start;
                  const state =
                    slot.stop <= now ? ' past' : slot.start <= now && programme ? ' live' : '';
                  return (
                    <div
                      key={slot.start}
                      id={cellId(i, slot)}
                      role="gridcell"
                      aria-selected={chosen}
                      aria-label={name + ', ' + dayName(slot.start, now) + ', ' + range(slot)}
                      className={'slot' + (programme ? '' : ' blank') + state}
                      style={{
                        left: STATION + x(slot.start),
                        width: x(slot.stop) - x(slot.start) - 3,
                      }}
                      onClick={() => {
                        // The first click selects and the second one plays.
                        if (chosen) tune(i);
                        else {
                          move(i);
                          seek(slot.start <= now && slot.stop > now ? null : slot.start);
                        }
                      }}
                    >
                      <span>
                        <strong>{name}</strong>
                        {programme && <small>{range(slot)}</small>}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {correcting && (
        <MatchDialog
          account={account}
          item={correcting}
          guide={rows.get(correcting.id)?.guide ?? null}
          close={() => {
            correct(null);
          }}
        />
      )}
    </>
  );
}

export function Guide({
  account,
  revision,
  active,
  play,
}: {
  account: number;
  revision: number;
  /** False while the player covers the page. */
  active: boolean;
  play: Choose;
}) {
  const { category, group, query, search, matches, categories, error, retry } = useDirectory(
    account,
    revision,
  );
  return (
    <section className="page liveDirectory guide">
      <div className="heading">
        <h2>Guía</h2>
        <select
          aria-label="Categoría"
          value={category}
          onChange={(e) => {
            group(e.target.value);
          }}
        >
          <option value="">Todos los canales</option>
          <option value={favorites}>Favoritos</option>
          {categories.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <label>
          <Search size={18} />
          <input
            aria-label="Buscar canales"
            placeholder="Buscar canales"
            value={query}
            onChange={(e) => {
              search(e.target.value);
            }}
          />
        </label>
      </div>
      {error ? (
        <button onClick={retry}>{error} Reintentar</button>
      ) : !matches ? (
        <i className="spin" />
      ) : !matches.first.total ? (
        <p>
          {query
            ? 'No hay coincidencias.'
            : category === favorites
              ? 'Guarda un canal con el marcador del reproductor y aparecerá aquí.'
              : 'No hay canales. Activa en Ajustes una fuente con televisión en directo.'}
        </p>
      ) : (
        <Grid
          key={JSON.stringify(matches.directory)}
          matches={matches}
          revision={revision}
          active={active}
          play={play}
        />
      )}
    </section>
  );
}
