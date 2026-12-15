// SPDX-License-Identifier: GPL-3.0-or-later
// Search as a section of its own, like Movies or Series: artwork in one row per kind of title,
// and a full grid with the same filters as the catalogs for one kind.
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { shouldGoBack } from './navigation';
import { api, message, type Entry, type Filters, type Listing, type Page } from './api';
import { previewSize, type Shelf } from './discovery';
import { Cards, Rail } from './Rails';
import { Refine } from './Refine';
import { usePreferences } from './preferences';
import type { Seed } from './Browse';
import './browse.css';

type Kind = 'movie' | 'series' | 'live';
const kinds: Record<Kind, string> = { movie: 'Películas', series: 'Series', live: 'Canales' };
const order: Kind[] = ['movie', 'series', 'live'];
const pageSize = 48;
const RECENT = 'recent-searches';

function recent(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(RECENT) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function remember(query: string) {
  const text = query.trim();
  if (!text) return;
  const list = [text, ...recent().filter((x) => x.toLowerCase() !== text.toLowerCase())];
  try {
    localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 8)));
  } catch {
    // Without storage the page still works; it only forgets.
  }
}

interface Props {
  id: number;
  seed: Seed;
  revision: number;
  active: boolean;
  scroll: (y: number) => void;
  visit: (item: Entry) => void;
  play: (item: Entry, items: Entry[], listing?: Listing) => void;
}

export function SearchPage({ id, seed, revision, active, scroll, visit, play }: Props) {
  const [query, search] = useState(seed.query ?? '');
  const [kind, choose] = useState<Kind | null>(null);
  const [filters, refine] = useState<Filters>(seed.filters ?? {});
  const [category, group] = useState('');
  const [offset, move] = useState(0);
  // Each answer keeps the request it belongs to, so an old one is never shown.
  const [found, setFound] = useState<{ key: string; rows: Shelf[] } | null>(null);
  const [listed, setListed] = useState<{ key: string; page: Page } | null>(null);
  const [failure, fail] = useState('');
  const [retry, again] = useState(0);
  const [history, setHistory] = useState(recent);
  const { safe, grouped } = usePreferences();
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const text = query.trim();
  const rowsKey = JSON.stringify([id, text, safe, grouped, revision, retry]);
  const pageKey = JSON.stringify([
    id,
    kind,
    category,
    text,
    filters,
    offset,
    safe,
    grouped,
    revision,
    retry,
  ]);
  const shelves = !kind && text && found?.key === rowsKey ? found.rows : null;
  const page = kind && listed?.key === pageKey ? listed.page : null;
  const pending = kind ? !page : !!text && !shelves;

  // Every kind at once: a row of each.
  useEffect(() => {
    if (kind || !text) return;
    let stale = false;
    const timer = setTimeout(() => {
      fail('');
      void Promise.all(
        order.map((k) =>
          api.browse(id, {
            kind: k,
            category: '',
            query: text,
            offset: 0,
            limit: previewSize,
            filters: { safe, grouped },
          }),
        ),
      )
        .then((pages) => {
          if (stale) return;
          const rows = pages.flatMap((p, i): Shelf[] => {
            const k = order[i] ?? 'movie';
            return p.total
              ? [{ key: k, kind: k, category: '', name: kinds[k], items: p.items, total: p.total }]
              : [];
          });
          setFound({ key: rowsKey, rows });
        })
        .catch((e: unknown) => {
          if (!stale) fail(message(e));
        });
    }, 230);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [id, kind, text, safe, grouped, rowsKey]);

  // One kind, with filters and pages.
  useEffect(() => {
    if (!kind) return;
    let stale = false;
    const timer = setTimeout(
      () => {
        fail('');
        void api
          .browse(id, {
            kind,
            category,
            query: text,
            offset,
            limit: pageSize,
            filters: { ...filters, safe, grouped },
          })
          .then((loaded) => {
            if (!stale) setListed({ key: pageKey, page: loaded });
          })
          .catch((e: unknown) => {
            if (!stale) fail(message(e));
          });
      },
      text ? 230 : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [id, kind, category, text, filters, offset, safe, grouped, pageKey]);

  // Escape goes from one kind back to every kind.
  const back = useEffectEvent(() => {
    show(null);
  });
  useEffect(() => {
    if (!kind || !active) return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (shouldGoBack(e)) {
        e.preventDefault();
        back();
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
    };
  }, [kind, active]);

  function show(next: Kind | null) {
    choose(next);
    refine({});
    group('');
    move(0);
    scroll(0);
  }
  function open(item: Entry, items: Entry[]) {
    remember(query);
    setHistory(recent());
    if (item.kind === 'live') play(item, items);
    else visit(item);
  }
  function resume(item: Entry) {
    remember(query);
    play(item, [item]);
  }
  /** Down or Enter from the box moves to the first result. */
  function leave(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'ArrowDown' && e.key !== 'Enter') return;
    const area = results.current;
    const first =
      area?.querySelector<HTMLElement>('.card') ?? area?.querySelector<HTMLElement>('button');
    if (!first) return;
    e.preventDefault();
    first.focus();
    first.scrollIntoView({ block: 'nearest' });
  }
  const catalog = kind === 'movie' || kind === 'series' ? kind : null;
  return (
    <>
      {failure && (
        <div className="notice" role="alert">
          {failure}
          <button
            onClick={() => {
              fail('');
              again((n) => n + 1);
            }}
          >
            Reintentar
          </button>
        </div>
      )}
      <header className="browse-tools search-tools">
        {kind && (
          <button
            aria-label="Volver a todos los resultados"
            onClick={() => {
              show(null);
              input.current?.focus();
            }}
          >
            <ArrowLeft size={19} />
          </button>
        )}
        <h2>{kind ? kinds[kind] : 'Buscar'}</h2>
        <div className="filters">
          <label className="search-box">
            <Search size={18} />
            <input
              ref={input}
              type="search"
              aria-label="Buscar títulos"
              autoFocus
              value={query}
              placeholder="Películas, series y canales"
              onKeyDown={leave}
              onChange={(e) => {
                search(e.target.value);
                move(0);
              }}
            />
            {query && (
              <button
                aria-label="Borrar búsqueda"
                onClick={() => {
                  search('');
                  move(0);
                  input.current?.focus();
                }}
              >
                <X size={15} />
              </button>
            )}
          </label>
        </div>
        <div className="parts" role="group" aria-label="Apartado">
          <button
            aria-pressed={!kind}
            onClick={() => {
              show(null);
            }}
          >
            Todo
          </button>
          {order.map((k) => (
            <button
              key={k}
              aria-pressed={kind === k}
              onClick={() => {
                show(k);
              }}
            >
              {kinds[k]}
            </button>
          ))}
        </div>
        {catalog && (
          <Refine
            account={id}
            kind={catalog}
            revision={revision}
            category={category}
            categories={page?.categories ?? []}
            filters={filters}
            change={(next, name) => {
              refine(next);
              group(name);
              move(0);
            }}
          />
        )}
      </header>
      <div className="page results search-results" ref={results}>
        {pending && !failure && (
          <div className="loading">
            <i className="spin" />
          </div>
        )}
        {!kind && !text && (
          <div className="search-start">
            <p>Escribe para buscar en películas, series y canales.</p>
            {history.length > 0 && (
              <div className="recent" role="group" aria-label="Búsquedas recientes">
                <h3>Búsquedas recientes</h3>
                {history.map((h) => (
                  <button
                    key={h}
                    onClick={() => {
                      search(h);
                    }}
                  >
                    {h}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {!kind && shelves && (
          <div className="rows">
            {shelves.map((row) => (
              <Rail
                key={row.key}
                account={id}
                row={{ ...row, name: row.name + ' · ' + String(row.total ?? row.items.length) }}
                all={() => {
                  show(row.kind as Kind);
                }}
                resume={resume}
                open={(item) => {
                  open(item, row.items);
                }}
              />
            ))}
            {!pending && !shelves.length && <p>No hay coincidencias con «{text}».</p>}
          </div>
        )}
        {kind && page && (
          <>
            <small>
              {page.total.toLocaleString('es-ES')} {page.total === 1 ? 'resultado' : 'resultados'}
            </small>
            {!pending && !page.total && <p>No hay coincidencias.</p>}
            <div className="cards">
              <Cards
                account={id}
                items={page.items}
                open={(item) => {
                  open(item, page.items);
                }}
                resume={resume}
              />
            </div>
            {page.total > pageSize && (
              <div className="pager">
                <button
                  aria-label="Anterior"
                  disabled={!offset || pending}
                  onClick={() => {
                    move(offset - pageSize);
                    scroll(0);
                  }}
                >
                  <ChevronLeft />
                </button>
                {1 + offset / pageSize} / {Math.ceil(page.total / pageSize)}
                <button
                  aria-label="Siguiente"
                  disabled={offset + pageSize >= page.total || pending}
                  onClick={() => {
                    move(offset + pageSize);
                    scroll(0);
                  }}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
