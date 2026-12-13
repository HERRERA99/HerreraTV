// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Bookmark, Play, Search, Tv } from 'lucide-react';
import { api, message, type Broadcast, type Entry, type Listing, type Page } from './api';
import { Flag } from './Flags';
import { current as airing, elapsed, useNow, useOnAir } from './guide';
import { clock, quality } from './labels';
import { usePreferences } from './preferences';
import './channels.css';

interface ListProps {
  label: string;
  count: number;
  height: number;
  initial?: number;
  activeFocus?: boolean;
  active?: number;
  onRange?: (range: number[]) => void;
  row: (i: number) => ReactNode;
  choose: (i: number) => void;
}

// A single tab stop keeps focus stable as offscreen rows leave the DOM.
function WindowList({
  label,
  count,
  height,
  initial = 0,
  activeFocus = false,
  active,
  onRange,
  row,
  choose,
}: ListProps) {
  const node = useRef<HTMLDivElement>(null);
  const id = useId();
  const [top, scroll] = useState(0);
  const [size, measure] = useState(540);
  const [cursor, move] = useState(initial);
  const start = Math.max(0, Math.floor(top / height) - 4);
  const end = Math.min(count, Math.ceil((top + size) / height) + 4);
  const current = Math.min(count - 1, Math.max(0, cursor));
  useEffect(() => {
    const el = node.current;
    if (!el) return;
    const resize = () => {
      measure(el.clientHeight || 540);
    };
    resize();
    if (activeFocus) el.focus({ preventScroll: true });
    if (initial) {
      el.scrollTop = Math.max(0, initial * height - el.clientHeight / 2);
      scroll(el.scrollTop);
    }
    if (typeof ResizeObserver === 'undefined') return;
    const watcher = new ResizeObserver(resize);
    watcher.observe(el);
    return () => {
      watcher.disconnect();
    };
  }, [height, initial, activeFocus]);
  useEffect(() => {
    onRange?.([start, end]);
  }, [start, end, onRange]);
  function focus(n: number) {
    const next = Math.max(0, Math.min(n, count - 1));
    move(next);
    const el = node.current;
    if (el) {
      const y = next * height;
      if (y < el.scrollTop) el.scrollTop = y;
      else if (y + height > el.scrollTop + size) el.scrollTop = y + height - size;
      scroll(el.scrollTop);
    }
  }
  return (
    <div
      ref={node}
      className="windowList"
      tabIndex={0}
      role="listbox"
      aria-label={label}
      aria-activedescendant={current >= start && current < end ? id + String(current) : undefined}
      onScroll={(e) => {
        scroll(e.currentTarget.scrollTop);
      }}
      onKeyDown={(e) => {
        const page = Math.max(1, Math.floor(size / height));
        switch (e.key) {
          case 'ArrowDown':
            focus(current + 1);
            break;
          case 'ArrowUp':
            focus(current - 1);
            break;
          case 'PageDown':
            focus(current + page);
            break;
          case 'PageUp':
            focus(current - page);
            break;
          case 'End':
            focus(count - 1);
            break;
          case 'Home':
            focus(0);
            break;
          case 'Enter':
          case ' ':
            choose(current);
            break;
          default:
            return;
        }
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div style={{ height: count * height, position: 'relative' }}>
        {Array.from({ length: Math.max(0, end - start) }, (_, k) => {
          const i = start + k;
          return (
            <div
              key={i}
              id={id + String(i)}
              role="option"
              aria-posinset={i + 1}
              aria-setsize={count}
              aria-selected={i === (active ?? current)}
              className={i === current ? 'cursor' : ''}
              style={{ top: i * height, height: height - 3 }}
              onClick={() => {
                focus(i);
                choose(i);
              }}
            >
              {row(i)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const batch = 80;
/** A list of channels, without the page on screen. */
type Directory = Pick<Listing, 'kind' | 'category' | 'query' | 'filters'>;

export function LiveQueue({
  account,
  listing,
  selected,
  select,
}: {
  account: number;
  listing: Listing;
  selected: number;
  select: (i: number, list: Entry[], page: Listing) => void;
}) {
  const [first, load] = useState<Page | null>(null);
  const [error, fail] = useState('');
  useEffect(() => {
    let alive = true;
    void api
      .browse(account, { ...listing, offset: 0, limit: batch })
      .then((page) => {
        if (alive) load(page);
      })
      .catch((e: unknown) => {
        if (alive) fail(message(e));
      });
    return () => {
      alive = false;
    };
  }, [account, listing]);
  if (error) return <p role="alert">{error}</p>;
  if (!first) return <i className="spin" />;
  return (
    <ChannelList
      account={account}
      directory={listing}
      first={first}
      selected={selected}
      play={(item, items, page) => {
        select(items.indexOf(item), items, page);
      }}
    />
  );
}
type Choose = (item: Entry, list: Entry[], listing: Listing) => void;
interface Matches {
  account: number;
  directory: Directory;
  first: Page;
}

/** Entry of the category list that shows the channels marked by the viewer. */
const favorites = '\0favorites';

export function Channels({
  account,
  revision,
  play,
}: {
  account: number;
  revision: number;
  play: Choose;
}) {
  const { grouped, safe } = usePreferences();
  const [category, group] = useState('');
  const [query, search] = useState('');
  const [matches, setMatches] = useState<Matches | null>(null);
  const [categories, list] = useState<string[]>([]);
  const [error, fail] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let alive = true;
    const marked = category === favorites;
    const directory: Directory = {
      kind: marked ? 'favorites' : 'live',
      category: marked ? '' : category,
      query: query.trim(),
      filters: { grouped, safe, ...(marked ? { only: 'live' } : {}) },
    };
    const timer = setTimeout(
      () => {
        void api
          .browse(account, { ...directory, offset: 0, limit: batch })
          .then((first) => {
            if (!alive) return;
            fail('');
            if (directory.category && !first.categories.includes(directory.category)) {
              group('');
              return;
            }
            setMatches({ first, account, directory });
            if (!marked) list(first.categories);
          })
          .catch((e: unknown) => {
            if (alive) fail(message(e));
          });
      },
      query ? 200 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [account, category, query, grouped, safe, revision, attempt]);
  const groups = ['', favorites, ...categories];
  const marked = category === favorites;
  const current =
    matches?.directory.kind === (marked ? 'favorites' : 'live') &&
    matches.directory.category === (marked ? '' : category) &&
    matches.directory.query === query.trim();
  const title = marked ? 'Favoritos' : category || 'Todos los canales';
  return (
    <section className="page liveDirectory">
      <div className="heading">
        <h2>En directo</h2>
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
      <div className="columns">
        <section>
          <h3>Categorías</h3>
          <WindowList
            label="Categorías"
            count={groups.length}
            active={groups.indexOf(category)}
            height={44}
            row={(i) =>
              i === 1 ? (
                <>
                  <Bookmark size={15} fill="currentColor" aria-hidden />
                  <strong>Favoritos</strong>
                </>
              ) : (
                <strong title={groups[i]}>{i === 0 ? 'Todos los canales' : groups[i]}</strong>
              )
            }
            choose={(i) => {
              group(groups[i] ?? '');
            }}
          />
        </section>
        <section>
          <h3>
            {title} {current && <small>{matches.first.total.toLocaleString('es-ES')}</small>}
          </h3>
          {error ? (
            <button
              onClick={() => {
                retry((x) => x + 1);
              }}
            >
              {error} Reintentar
            </button>
          ) : !current ? (
            <i className="spin" />
          ) : !matches.first.total ? (
            <p>
              {query
                ? 'No hay coincidencias.'
                : marked
                  ? 'Guarda un canal con el marcador del reproductor y aparecerá aquí.'
                  : 'No hay canales en esta categoría.'}
            </p>
          ) : (
            <ChannelList key={JSON.stringify(matches.directory)} {...matches} play={play} />
          )}
        </section>
      </div>
    </section>
  );
}

/** What is on now, with its progress. */
function Now({ live, next, now }: { live: Broadcast; next: Broadcast | undefined; now: number }) {
  return (
    <>
      <small title={next ? 'Después: ' + next.title + ' · ' + clock(next.start) : undefined}>
        <b>{live.title}</b> · hasta las {clock(live.stop)}
      </small>
      <span className="airing" aria-hidden>
        <i style={{ width: String(elapsed(live, now)) + '%' }} />
      </span>
    </>
  );
}

function ChannelList({
  account,
  directory,
  first,
  selected,
  play,
}: Matches & { selected?: number; play: Choose }) {
  const { kind, category, query, filters } = directory;
  const [range, request] = useState([0, 0]);
  const [cache, store] = useState<{ first: Page; pages: Map<number, Entry[]> }>({
    first,
    pages: new Map(),
  });
  const [failure, fail] = useState('');
  const [attempt, retry] = useState(0);
  const pages = cache.first === first ? cache.pages : new Map<number, Entry[]>();
  const from = Math.floor((range[0] ?? 0) / batch) * batch;
  const to = Math.floor(Math.max(0, (range[1] ?? 0) - 1) / batch) * batch;
  useEffect(() => {
    let alive = true;
    // Bound the cache to the visible pages and avoid a request per scroll event.
    const timer = setTimeout(() => {
      const missing: number[] = [];
      for (let at = from; at <= to; at += batch)
        if (at && !(cache.first === first && cache.pages.has(at))) missing.push(at);
      if (!missing.length) return;
      void Promise.all(
        missing.map(async (offset) => {
          const page = await api.browse(account, {
            kind,
            query,
            category,
            ...(filters ? { filters } : {}),
            offset,
            limit: batch,
          });
          return [offset, page.items] as const;
        }),
      )
        .then((entries) => {
          if (!alive) return;
          const next = new Map(cache.first === first ? cache.pages : []);
          for (const [offset, items] of entries) next.set(offset, items);
          for (const offset of next.keys())
            if (offset < from - batch || offset > to + batch) next.delete(offset);
          store({ first, pages: next });
          fail('');
        })
        .catch((e: unknown) => {
          if (alive) fail(message(e));
        });
    }, 40);
    return () => {
      clearTimeout(timer);
      alive = false;
    };
  }, [account, from, to, first, kind, query, category, filters, cache, attempt]);
  function at(i: number) {
    const offset = Math.floor(i / batch) * batch;
    const items = offset === 0 ? first.items : pages.get(offset);
    return { items, item: items?.[i - offset], offset };
  }
  const visible = [];
  for (let i = range[0] ?? 0; i < (range[1] ?? 0); i++) {
    const id = at(i).item?.id;
    if (id) visible.push(id);
  }
  const air = useOnAir(account, visible);
  const now = useNow();
  return (
    <>
      {failure && (
        <button
          onClick={() => {
            fail('');
            retry((n) => n + 1);
          }}
        >
          {failure} Reintentar
        </button>
      )}
      <WindowList
        label="Canales"
        count={first.total}
        height={68}
        initial={selected ?? 0}
        activeFocus={selected !== undefined}
        {...(selected !== undefined ? { active: selected } : {})}
        onRange={request}
        choose={(i) => {
          const { item, items, offset } = at(i);
          if (item && items)
            play(item, items, {
              kind,
              category,
              query,
              ...(filters ? { filters } : {}),
              offset,
              limit: batch,
              total: first.total,
            });
        }}
        row={(i) => {
          const { item } = at(i);
          if (!item) return <span className="placeholder">Cargando…</span>;
          const { live, next } = airing(air.get(item.id), now);
          return (
            <>
              <small className="number">{String(i + 1).padStart(2, '0')}</small>
              <span className="station">
                <Tv size={19} />
                {item.logo && (
                  <img
                    key={item.logo}
                    referrerPolicy="no-referrer"
                    src={item.logo}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.hidden = true;
                    }}
                  />
                )}
              </span>
              <span className="stationTitle">
                <strong title={item.label}>{item.title}</strong>
                {live ? <Now live={live} next={next} now={now} /> : <small>{item.category}</small>}
              </span>
              <span className="traits">
                {item.sources > 1 && <small>{item.sources} fuentes</small>}
                {(item.height ?? 0) >= 720 && <b>{quality(item.height)}</b>}
                {item.locale && <Flag code={item.locale} />}
              </span>
              {item.favorite && <Bookmark size={15} fill="currentColor" />}
              <Play className="watch" size={16} fill="currentColor" />
            </>
          );
        }}
      />
    </>
  );
}
