// SPDX-License-Identifier: GPL-3.0-or-later
import { shouldGoBack } from './navigation';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, LayoutGrid, Search, X } from 'lucide-react';
import {
  api,
  message,
  types,
  type Entry,
  type Filter,
  type Filters,
  type Listing,
  type Page,
} from './api';
import {
  batchSize,
  discover,
  previewSize,
  type Discovery,
  type Collection,
  type Shelf,
} from './discovery';
import { Billboard, Cards, Rail } from './Rails';
import { Eraser } from './Eraser';
import { Refine } from './Refine';
import { usePreferences } from './preferences';
import './browse.css';

type View = 'home' | Exclude<Filter, 'live'>;
/** Search or filters to open a section with. */
export interface Seed {
  query?: string;
  filters?: Filters;
}
interface Props {
  id: number;
  /** The provider can complete the details of a title. */
  remote: boolean;
  view: View;
  seed: Seed;
  revision: number;
  active: boolean;
  scroll: (y: number) => void;
  main: RefObject<HTMLElement | null>;
  visit: (item: Entry) => void;
  play: (item: Entry, items: Entry[], listing?: Listing) => void;
  navigate: (view: Filter) => void;
  changed: () => void;
}
const pageSize = 48;
const only = {
  '': 'Todo',
  live: 'Canales',
  movie: 'Películas',
  series: 'Series',
} as const;
type Only = keyof typeof only;

function Categories({
  id,
  groups,
  home,
  render,
}: {
  id: number;
  groups: Discovery['groups'];
  home: boolean;
  render: (row: Shelf) => React.ReactNode;
}) {
  const [rows, show] = useState<Shelf[]>([]);
  const [count, expand] = useState(batchSize);
  const [error, fail] = useState('');
  const [retry, again] = useState(0);
  const end = useRef<HTMLButtonElement>(null);
  const loaded = useRef<{ groups: Discovery['groups']; count: number } | null>(null);
  useEffect(() => {
    if (!groups.length) return;
    let active = true;
    const batch = async () => {
      const start = loaded.current?.groups === groups ? loaded.current.count : 0;
      try {
        for (let index = start; index < Math.min(groups.length, count); index += batchSize) {
          const keys = groups.slice(index, index + batchSize);
          const items = await api.categoryRows(id, keys);
          if (!active) return;
          const next = keys.map(([kind, category], i) => ({
            kind,
            category,
            key: JSON.stringify([kind, category]),
            name: home ? types[kind] + ' · ' + category : category,
            items: items[i] ?? [],
          }));
          const stop = index + keys.length;
          loaded.current = { groups, count: stop };
          show((old) => [...old.slice(0, index), ...next, ...old.slice(stop, groups.length)]);
        }
        fail('');
      } catch (e) {
        if (active) fail(message(e));
      }
    };
    void batch();
    return () => {
      active = false;
    };
  }, [id, groups, home, count, retry]);
  useEffect(() => {
    if (!end.current || typeof IntersectionObserver === 'undefined' || error || rows.length < count)
      return;
    const observer = new IntersectionObserver(
      (events) => {
        if (events.some((e) => e.isIntersecting)) expand(count + batchSize);
      },
      { rootMargin: '380px' },
    );
    observer.observe(end.current);
    return () => {
      observer.disconnect();
    };
  }, [rows, count, error]);
  return (
    <>
      {rows.filter((r) => r.items.length).map(render)}
      {error ? (
        <div className="notice" role="alert">
          {error}
          <button
            onClick={() => {
              again((n) => n + 1);
            }}
          >
            Reintentar
          </button>
        </div>
      ) : (
        rows.length < groups.length && (
          <button
            ref={end}
            disabled={rows.length < count}
            className="more-groups"
            onClick={() => {
              expand(count + batchSize);
            }}
          >
            {rows.length < count ? 'Cargando…' : 'Más categorías'}
          </button>
        )
      )}
    </>
  );
}

export function Browse({
  id,
  remote,
  view,
  seed,
  revision,
  active,
  main,
  scroll,
  visit,
  play,
  navigate,
  changed,
}: Props) {
  const scope = view === 'home' || view === 'movie' || view === 'series' ? view : null;
  const [overview, setOverview] = useState<Discovery>();
  const [collection, setCollection] = useState<Collection | null>(null);
  const [query, search] = useState(seed.query ?? '');
  const [category, group] = useState('');
  const [filters, refine] = useState<Filters>(seed.filters ?? {});
  const [part, show] = useState<Only>('');
  const { grouped, safe } = usePreferences();
  const [offset, move] = useState(0);
  const [page, setPage] = useState<Page>();
  const [pending, wait] = useState(true);
  const [failure, fail] = useState('');
  const [retry, again] = useState(0);
  const refined = Object.keys(filters).length > 0;
  const grid = !scope || !!collection || !!query || !!category || refined;
  const kind = collection?.kind ?? (view === 'home' ? '' : view);
  // Filters need a whole catalog. Rows such as the latest titles keep their own rule.
  const catalog = view === 'movie' || view === 'series' ? view : null;
  const filtering = catalog !== null && (!collection || collection.kind === catalog);
  const position = useRef<{ top: number; button: HTMLElement | null } | null>(null);
  const keep = () => {
    if (!grid)
      position.current = {
        top: main.current?.scrollTop ?? 0,
        button: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      };
    scroll(0);
    move(0);
  };
  function reset() {
    search('');
    group('');
    refine({});
    setCollection(null);
    move(0);
    setPage(undefined);
    fail('');
  }
  useLayoutEffect(() => {
    if (!grid && position.current && main.current) {
      scroll(position.current.top);
      position.current.button?.focus({ preventScroll: true });
      position.current = null;
    }
  }, [grid, main, scroll]);
  useEffect(() => {
    if (!scope || !grid || !active) return;
    const key = (e: KeyboardEvent) => {
      if (shouldGoBack(e)) {
        e.preventDefault();
        reset();
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
    };
  }, [scope, grid, active]);
  useEffect(() => {
    if (!scope) return;
    let stale = false;
    void discover(id, scope)
      .then((data) => {
        if (!stale) setOverview(data);
      })
      .catch((e: unknown) => {
        if (!stale) fail(message(e));
      });
    return () => {
      stale = true;
    };
  }, [id, scope, grouped, safe, revision, retry]);
  useEffect(() => {
    if (!grid) return;
    let stale = false;
    const run = async () => {
      wait(true);
      fail('');
      try {
        const loaded = await api.browse(id, {
          kind,
          category,
          query: query.trim(),
          offset,
          limit: pageSize,
          filters: { ...filters, ...(part ? { only: part } : {}), grouped, safe },
        });
        if (stale) return;
        if (offset && offset >= loaded.total) {
          move(0);
          return;
        }
        setPage(loaded);
      } catch (e) {
        if (!stale) fail(message(e));
      } finally {
        if (!stale) wait(false);
      }
    };
    const timer = setTimeout(() => void run(), query ? 230 : 0);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [id, kind, category, query, filters, part, grouped, safe, offset, revision, retry, grid]);
  function all(row: Collection) {
    if (row.kind === 'live' || row.kind === 'favorites') {
      navigate(row.kind);
      return;
    }
    keep();
    setPage(undefined);
    setCollection(row);
    refine(row.filters ?? {});
    group(row.category);
    wait(true);
  }
  function resume(item: Entry) {
    if (item.kind === 'live') {
      const channels = overview?.rows.find((r) => r.kind === 'live');
      // A selection of channels is not a page of the directory, so it has no listing.
      const listing: Listing | undefined = channels?.total
        ? {
            kind: 'live',
            category: '',
            query: '',
            offset: 0,
            limit: previewSize,
            total: channels.total,
            filters: { safe: true },
          }
        : undefined;
      play(item, channels?.items ?? [item], listing);
    } else play(item, [item]);
  }
  function act(job: Promise<unknown>) {
    void job.then(changed).catch((e: unknown) => {
      fail(message(e));
    });
  }
  function surprise() {
    const pool = overview?.pool ?? [];
    const item = pool[Math.floor(Math.random() * pool.length)];
    if (item) visit(item);
  }
  function render(row: Shelf) {
    return (
      <Rail
        key={row.key}
        account={id}
        row={row}
        remove={(item) => {
          act(api.dismiss(id, item));
        }}
        all={() => {
          all(row);
        }}
        resume={resume}
        open={(item) => {
          if (item.kind !== 'live') visit(item);
          else if (row.kind === 'live') resume(item);
          else play(item, row.items);
        }}
      />
    );
  }
  const categories = collection ? [] : scope ? overview?.categories : page?.categories;
  const mixed = view === '' || view === 'favorites' || view === 'recent';
  const name = collection?.name ?? (view === 'home' ? 'Inicio' : types[view]);
  const home = view === 'home';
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
      {(!home || grid) && (
        <header className={'browse-tools' + (scope ? ' compact' : '')}>
          {scope && grid && (
            <button aria-label="Volver a las filas" onClick={reset}>
              <ArrowLeft size={19} />
            </button>
          )}
          <h2>{name}</h2>
          <div className="filters">
            <label>
              <Search size={18} />
              <input
                aria-label="Buscar títulos"
                autoFocus={view === ''}
                value={query}
                placeholder={view === '' ? 'Buscar en toda la biblioteca' : 'Buscar títulos'}
                onChange={(e) => {
                  keep();
                  search(e.target.value);
                }}
              />
              {query && (
                <button
                  aria-label="Borrar búsqueda"
                  onClick={() => {
                    search('');
                    move(0);
                  }}
                >
                  <X size={15} />
                </button>
              )}
            </label>
            {view === 'recent' && !!page?.total && !query && (
              <Eraser
                key={part}
                account={id}
                name={part ? 'el historial de ' + only[part].toLowerCase() : 'todo el historial'}
                label={part ? 'Borrar ' + only[part].toLowerCase() : 'Borrar historial'}
                scope={
                  part
                    ? { type: 'kind', kind: part === 'series' ? 'episode' : part }
                    : { type: 'all' }
                }
                done={() => {
                  move(0);
                  changed();
                }}
              />
            )}
            {!catalog && !!categories?.length && (
              <select
                aria-label="Categoría"
                value={category}
                onChange={(e) => {
                  keep();
                  group(e.target.value);
                }}
              >
                <option value="">Todas las categorías</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
            {scope && !grid && view !== 'home' && (
              <button
                onClick={() => {
                  all({ kind: view, category: '', name: types[view] });
                }}
              >
                <LayoutGrid size={17} />
                Ver todo
              </button>
            )}
          </div>
          {mixed && (
            <div className="parts" role="group" aria-label="Tipo de contenido">
              {(Object.keys(only) as Only[]).map((key) => (
                <button
                  key={key}
                  aria-pressed={part === key}
                  onClick={() => {
                    show(key);
                    move(0);
                  }}
                >
                  {only[key]}
                </button>
              ))}
            </div>
          )}
          {filtering && (
            <Refine
              account={id}
              kind={catalog}
              revision={revision}
              category={category}
              categories={overview?.categories ?? []}
              filters={filters}
              change={(next, name) => {
                keep();
                refine(next);
                group(name);
                if (collection)
                  setCollection({ kind: catalog, category: name, name: name || types[catalog] });
              }}
            />
          )}
        </header>
      )}
      {scope && (
        <div hidden={grid} className="explore">
          {!overview && !failure && (
            <div className="loading">
              <i className="spin" />
            </div>
          )}
          {overview && (
            <>
              <Billboard
                account={id}
                items={overview.featured}
                remote={remote}
                active={active && !grid}
                open={visit}
                resume={resume}
                save={(item) => {
                  act(api.favorite(id, item));
                }}
                surprise={overview.pool.length > 1 ? surprise : undefined}
              />
              <div className="rows">
                {overview.rows.map(render)}
                <Categories id={id} groups={overview.groups} home={home} render={render} />
                {!overview.rows.length && !overview.groups.length && (
                  <p>Esta fuente no ofrece contenido en esta sección.</p>
                )}
              </div>
            </>
          )}
        </div>
      )}
      {grid && (
        <div className="page results">
          {pending && !page && (
            <div className="loading">
              <i className="spin" />
            </div>
          )}
          {page && (
            <>
              <small>
                {page.total.toLocaleString('es-ES')} {page.total === 1 ? 'resultado' : 'resultados'}
              </small>
              {!pending && !page.total && !failure && (
                <p>
                  {query || category || refined || part
                    ? 'No hay coincidencias.'
                    : view === 'favorites'
                      ? 'Añade títulos a Favoritos desde su ficha o el reproductor.'
                      : view === 'recent'
                        ? 'Tu historial aparecerá cuando reproduzcas un título.'
                        : 'Esta fuente no ofrece contenido en esta sección.'}
                </p>
              )}
              <div className="cards">
                <Cards
                  account={id}
                  dated={view === 'recent'}
                  remove={
                    view === 'recent'
                      ? (item) => {
                          act(
                            api.clearHistory(id, { type: 'one', kind: item.kind, media: item.id }),
                          );
                        }
                      : undefined
                  }
                  removeLabel="Quitar del historial"
                  items={page.items}
                  open={(item) => {
                    if (item.kind === 'live') play(item, page.items);
                    else visit(item);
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
      )}
    </>
  );
}
