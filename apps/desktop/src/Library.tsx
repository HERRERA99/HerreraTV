// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  History,
  House,
  Play,
  Plus,
  Search,
  Settings2,
  Tv,
  Check,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  api,
  episodeLabel,
  mediaKey,
  message,
  resumeAt,
  time,
  types,
  type Account,
  type Entry,
  type Filter,
  type Listing,
  type Page,
} from './api';
import { Brand } from './Welcome';
import { Player, type Queue } from './Player';

const sections = { home: 'Inicio', ...types, settings: 'Ajustes' };
type View = Filter | 'home' | 'settings';
const nav: [View, typeof Tv][] = [
  ['home', House],
  ['live', Tv],
  ['movie', Film],
  ['series', Clapperboard],
  ['favorites', Bookmark],
  ['recent', History],
  ['', Search],
  ['settings', Settings2],
];
const label = (e: Entry) =>
  ({ live: 'En directo', movie: 'Película', series: 'Serie', episode: 'Episodio' })[e.kind];
const pageSize = 48;

function Poster({ item }: { item: Entry }) {
  const [failed, setFailed] = useState(false);
  const Icon = item.kind === 'live' ? Tv : item.kind === 'series' ? Clapperboard : Film;
  return (
    <div className={'poster ' + item.kind}>
      {item.logo && !failed ? (
        <img
          loading="lazy"
          referrerPolicy="no-referrer"
          src={item.logo}
          alt=""
          onError={() => {
            setFailed(true);
          }}
        />
      ) : (
        <>
          <Icon size={28} />
          <b>{item.title.slice(0, 30)}</b>
        </>
      )}
      {item.favorite && <Bookmark className="marked" size={22} fill="currentColor" />}
      {resumeAt(item) > 0 && (
        <div className="track">
          <div style={{ width: String((100 * item.position) / item.duration) + '%' }} />
        </div>
      )}
    </div>
  );
}

interface Props {
  account: Account;
  settings: ReactNode;
  generation: number;
  notice: string;
  dismiss: () => void;
}
export function Library({ account, settings, generation, notice, dismiss }: Props) {
  const [view, setView] = useState<View>('home');
  const [query, search] = useState('');
  const [category, group] = useState('');
  const [offset, move] = useState(0);
  const [revision, reload] = useState(0);
  const [rows, setRows] = useState<{ kind: Filter; page: Page }[]>([]);
  const [failure, fail] = useState('');
  const [pending, wait] = useState(true);
  const [detail, show] = useState<Entry | null>(null);
  const [playing, play] = useState<Queue | null>(null);
  const main = useRef<HTMLElement>(null);
  const opening = useRef(false);
  const id = account.id;
  const page = rows[0]?.page;
  const featured =
    rows.find((r) => r.kind === 'recent')?.page.items[0] ??
    rows.find((r) => r.kind === 'movie')?.page.items[0] ??
    rows[0]?.page.items[0];

  function navigate(next: View) {
    setView(next);
    // Selecting the current section again changes nothing else, but must still load.
    reload((n) => n + 1);
    search('');
    group('');
    move(0);
    setRows([]);
    wait(true);
    if (main.current) main.current.scrollTop = 0;
  }

  useEffect(() => {
    if (view === 'settings') return;
    let stale = false;
    const run = async () => {
      wait(true);
      fail('');
      try {
        const kinds: Filter[] =
          view === 'home' ? ['recent', 'favorites', 'live', 'movie', 'series'] : [view];
        const loaded = await Promise.all(
          kinds.map(async (kind) => ({
            kind,
            page: await api.browse(id, {
              kind,
              category,
              query: query.trim(),
              offset,
              limit: view === 'home' ? 5 : pageSize,
            }),
          })),
        );
        if (stale) return;
        if (offset && loaded[0]?.page.total !== undefined && offset >= loaded[0].page.total) {
          move(0);
          return;
        }
        setRows(loaded.filter((row) => view !== 'home' || row.page.total > 0));
      } catch (e) {
        if (!stale) fail(message(e));
      } finally {
        if (!stale) wait(false);
      }
    };
    const timer = setTimeout(() => void run(), query ? 240 : 0);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [id, view, category, query, offset, revision, generation]);

  async function start(item: Entry, items: Entry[], listing?: Listing, fromStart = false) {
    if (opening.current) return;
    if (item.kind === 'episode' && item.seriesId && !items.some((x) => x.seriesId && x !== item)) {
      // History only knows this episode. Load its siblings so the next one can follow.
      opening.current = true;
      items = await api.episodes(id, item.seriesId).catch(() => [item]);
      opening.current = false;
    }
    show(null);
    const filtered = items.filter((x) => x.kind === item.kind);
    const list = filtered.some((x) => x.id === item.id) ? filtered : [item];
    play({
      item,
      items: list,
      index: list.findIndex((x) => x.id === item.id),
      listing,
      start: fromStart ? 0 : resumeAt(item),
    });
  }
  function open(item: Entry, items: Entry[], kind: Filter) {
    if (item.kind === 'live') {
      const listing =
        kind === 'live'
          ? {
              kind,
              category,
              query: query.trim(),
              offset,
              limit: items.length === 5 && view === 'home' ? 5 : pageSize,
            }
          : undefined;
      void start(item, items, listing);
    } else show(item);
  }
  async function toggle(item: Entry) {
    try {
      await api.favorite(id, item);
      show((old) =>
        old && mediaKey(old) === mediaKey(item) ? { ...old, favorite: !old.favorite } : old,
      );
      reload((n) => n + 1);
    } catch (e) {
      fail(message(e));
    }
  }

  return (
    <>
      <div className="shell" inert={!!playing}>
        <aside>
          <Brand />
          <nav>
            {nav.map(([key, Icon]) => (
              <button
                key={key}
                aria-current={key === view ? 'page' : undefined}
                onClick={() => {
                  navigate(key);
                }}
              >
                <Icon size={20} />
                {sections[key]}
              </button>
            ))}
          </nav>
          <button
            className="profile"
            onClick={() => {
              navigate('settings');
            }}
          >
            <b>{account.name[0]?.toUpperCase()}</b>
            <span>
              {account.name}
              <small>Gestionar fuentes</small>
            </span>
          </button>
        </aside>
        <main ref={main}>
          {(notice || failure) && (
            <div className="notice" role="status">
              {failure || notice}
              <button
                aria-label="Cerrar aviso"
                onClick={() => {
                  dismiss();
                  fail('');
                }}
              >
                <X size={17} />
              </button>
            </div>
          )}
          {view === 'settings' ? (
            <section className="page">{settings}</section>
          ) : (
            <>
              {view === 'home' && featured && (
                <section className="hero">
                  {featured.logo && (
                    <img
                      referrerPolicy="no-referrer"
                      src={featured.logo}
                      alt=""
                      onError={(e) => {
                        e.currentTarget.hidden = true;
                      }}
                      key={featured.logo}
                    />
                  )}
                  <div className="eyebrow">
                    {resumeAt(featured) ? 'CONTINUAR VIENDO' : label(featured)}
                  </div>
                  <h2>{featured.series ?? featured.title}</h2>
                  <p>
                    {featured.series
                      ? episodeLabel(featured)
                      : [featured.description, featured.category, account.name].find(Boolean)}
                  </p>
                  <div className="actions">
                    <button
                      className="primary"
                      onClick={() => {
                        if (featured.kind === 'series') show(featured);
                        else if (featured.kind === 'live')
                          open(
                            featured,
                            rows.find((r) => r.kind === 'live')?.page.items ?? [],
                            'live',
                          );
                        else void start(featured, [featured]);
                      }}
                    >
                      <Play size={19} fill="currentColor" />
                      {featured.kind === 'series'
                        ? 'Ver episodios'
                        : resumeAt(featured)
                          ? 'Continuar'
                          : 'Reproducir'}
                    </button>
                    <Save item={featured} toggle={toggle} />
                  </div>
                </section>
              )}
              <div className={view === 'home' ? 'rows' : 'page'}>
                {view !== 'home' && (
                  <>
                    <div className="heading">
                      <h2>{sections[view]}</h2>
                      <small>{page?.total.toLocaleString('es-ES')} resultados</small>
                    </div>
                    <div className="filters">
                      <label>
                        <Search size={19} />
                        <input
                          aria-label="Buscar títulos"
                          autoFocus={view === ''}
                          placeholder={
                            view === '' ? 'Buscar en toda la biblioteca' : 'Buscar en esta sección'
                          }
                          value={query}
                          onChange={(e) => {
                            search(e.target.value);
                            move(0);
                          }}
                        />
                      </label>
                      {(category || !!page?.categories.length) && (
                        <select
                          aria-label="Categoría"
                          value={category}
                          onChange={(e) => {
                            group(e.target.value);
                            move(0);
                          }}
                        >
                          <option value="">Todas las categorías</option>
                          {page?.categories.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </>
                )}
                {pending && !page && (
                  <div className="loading">
                    <i className="spin" />
                  </div>
                )}
                {!pending && !page?.total && !failure && (
                  <p>
                    {query || category
                      ? 'No hay coincidencias.'
                      : view === 'favorites'
                        ? 'Añade títulos a Mi lista desde su ficha o el reproductor.'
                        : view === 'recent'
                          ? 'Tu historial aparecerá cuando reproduzcas un título.'
                          : 'Esta fuente no ofrece contenido en esta sección.'}
                  </p>
                )}
                {rows.map(({ kind, page: p }) => (
                  <section key={kind}>
                    {view === 'home' && (
                      <div className="heading">
                        <h3>{kind === 'recent' ? 'Visto recientemente' : types[kind]}</h3>
                        <button
                          className="plain"
                          onClick={() => {
                            navigate(kind);
                          }}
                        >
                          Ver todo
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    )}
                    <div className={'cards ' + (kind === 'live' ? 'channels' : '')}>
                      {p.items.map((item) => (
                        <button
                          className="card"
                          key={mediaKey(item)}
                          title={item.title}
                          onClick={() => {
                            open(item, p.items, kind);
                          }}
                        >
                          <Poster item={item} />
                          <strong>{item.series ?? item.title}</strong>
                          <small>
                            {item.series ? episodeLabel(item) : item.category || label(item)}
                          </small>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
                {view !== 'home' && page && page.total > pageSize && (
                  <div className="pager">
                    <button
                      aria-label="Anterior"
                      disabled={!offset || pending}
                      onClick={() => {
                        move(offset - pageSize);
                        if (main.current) main.current.scrollTop = 0;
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
                        if (main.current) main.current.scrollTop = 0;
                      }}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>
      {detail && (
        <Detail
          item={detail}
          id={id}
          close={() => {
            show(null);
          }}
          toggle={toggle}
          start={(...args) => void start(...args)}
        />
      )}
      {playing && (
        <Player
          account={id}
          queue={playing}
          close={() => {
            play(null);
            reload((n) => n + 1);
          }}
        />
      )}
    </>
  );
}

function Save({ item, toggle }: { item: Entry; toggle: (item: Entry) => Promise<void> }) {
  return (
    <button aria-pressed={item.favorite} onClick={() => void toggle(item)}>
      {item.favorite ? <Check /> : <Plus />}Mi lista
    </button>
  );
}

function Detail({
  item,
  id,
  close,
  toggle,
  start,
}: {
  item: Entry;
  id: number;
  close: () => void;
  toggle: (item: Entry) => Promise<void>;
  start: (e: Entry, list: Entry[], listing?: Listing, restart?: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [episodes, setEpisodes] = useState<Entry[]>([]);
  const [season, setSeason] = useState('');
  const [error, setError] = useState('');
  const [refresh, update] = useState(0);
  const [busy, wait] = useState(item.kind === 'series');
  const series = item.kind === 'series' ? item.id : item.seriesId;
  const resume = episodes.find((e) => resumeAt(e) > 0) ?? episodes[0];
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (!series) return;
    let active = true;
    void api
      .episodes(id, series, refresh > 0)
      .then((list) => {
        if (!active) return;
        setEpisodes(list);
        setSeason(String((list.find((e) => resumeAt(e) > 0) ?? list[0])?.season ?? 1));
        setError(list.length ? '' : 'No hay episodios disponibles.');
      })
      .catch((e: unknown) => {
        if (active) setError(message(e));
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [series, id, refresh]);
  return (
    <dialog ref={dialog} onCancel={close} aria-label={item.title}>
      <button className="close" onClick={close} aria-label="Cerrar">
        <X />
      </button>
      <div className="detail">
        <Poster item={item} />
        <div>
          <small>
            {item.series ?? label(item)} · {item.series ? episodeLabel(item, false) : item.category}
          </small>
          <h2>{item.title}</h2>
          {item.description && <p>{item.description}</p>}
          <div className="actions">
            {!['series'].includes(item.kind) && (
              <button
                className="primary"
                onClick={() => {
                  start(item, episodes);
                }}
              >
                <Play fill="currentColor" size={16} />
                {resumeAt(item) ? 'Continuar · ' + time(item.position) : 'Reproducir'}
              </button>
            )}
            {item.kind === 'series' && resume && (
              <button
                className="primary"
                onClick={() => {
                  start(resume, episodes);
                }}
              >
                <Play fill="currentColor" size={16} />
                {(resumeAt(resume) ? 'Continuar ' : 'Ver ') + episodeLabel(resume, false)}
              </button>
            )}
            <Save item={item} toggle={toggle} />
            {!!resumeAt(item) && (
              <button
                onClick={() => {
                  start(item, episodes, undefined, true);
                }}
              >
                Desde el principio
              </button>
            )}
          </div>
        </div>
      </div>
      {item.kind === 'series' && (
        <>
          <div className="heading">
            <select
              aria-label="Temporada"
              value={season}
              onChange={(e) => {
                setSeason(e.target.value);
              }}
            >
              {Array.from(new Set(episodes.map((e) => e.season ?? 1))).map((s) => (
                <option value={s} key={s}>
                  Temporada {s}
                </option>
              ))}
            </select>
            <button
              disabled={busy}
              onClick={() => {
                wait(true);
                update((n) => n + 1);
              }}
            >
              <RefreshCw size={16} />
              {busy ? 'Cargando…' : 'Actualizar'}
            </button>
          </div>
          {episodes
            .filter((e) => String(e.season ?? 1) === season)
            .map((e) => (
              <button
                className="chapter"
                key={e.id}
                onClick={() => {
                  start(e, episodes);
                }}
              >
                <b>{e.episode ?? '·'}</b>
                <Poster item={e} />
                <span>
                  <strong>{e.title}</strong>
                  {e.description && <small>{e.description}</small>}
                  {resumeAt(e) > 0 && (
                    <small>
                      Quedan {Math.max(1, Math.round((e.duration - e.position) / 60))} min
                    </small>
                  )}
                </span>
                <Play size={20} fill="currentColor" />
              </button>
            ))}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
