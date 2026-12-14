// SPDX-License-Identifier: GPL-3.0-or-later
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  ArrowLeft,
  AudioLines,
  BookmarkCheck,
  BookmarkPlus,
  Captions,
  Check,
  Clapperboard,
  ExternalLink,
  Play,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  Star,
} from 'lucide-react';
import {
  api,
  episodeLabel,
  finished,
  message,
  resumeAt,
  time,
  type Account,
  type Entry,
} from './api';
import { Streams } from './Streams';
import { Episodes, Versions } from './Episodes';
import { badges, runtime } from './facts';
import { Flag } from './Flags';
import { decimal, remaining } from './labels';
import { codes } from './languages';
import { TitleExtras } from './TitleExtras';
import './title.css';

function Art({ item }: { item: Entry }) {
  const [failed, setFailed] = useState<string[]>([]);
  const backdrop = item.metadata?.backdrop;
  const src = [backdrop, item.logo].find((url) => url && !failed.includes(url));
  if (!src) return null;
  const poster = src !== backdrop;
  return (
    <div className={'title-art' + (poster ? ' vertical' : '')}>
      {poster && <img className="wash" alt="" referrerPolicy="no-referrer" src={src} />}
      <img
        alt=""
        referrerPolicy="no-referrer"
        src={src}
        onError={() => {
          setFailed((old) => [...old, src]);
        }}
      />
    </div>
  );
}

/** Audio and subtitle languages. Reading the file settles what the name only suggests. */
function Languages({
  item,
  sample,
  checking,
  check,
}: {
  item: Entry;
  sample: Entry | undefined;
  checking: boolean;
  check: () => void;
}) {
  const m = item.metadata ?? {};
  const confirmed = m.audios !== undefined;
  const heard = codes(m.audios);
  const audio = heard.length ? heard : item.audio;
  const subtitles = codes(m.subs ?? m.subtitles);
  return (
    <div className="title-languages">
      {!!audio.length && (
        <div aria-label="Idiomas de audio" role="group">
          <AudioLines size={17} aria-hidden />
          {audio.map((code) => (
            <Flag key={code} code={code} named />
          ))}
        </div>
      )}
      {!!subtitles.length && (
        <div aria-label="Subtítulos" role="group">
          <Captions size={17} aria-hidden />
          {subtitles.map((code) => (
            <Flag key={code} code={code} named />
          ))}
        </div>
      )}
      {sample && !confirmed && (
        <button
          className="plain"
          disabled={checking}
          title="Abre el archivo un momento para leer sus pistas de audio y subtítulos"
          onClick={check}
        >
          {checking ? <i className="spin" /> : <ScanSearch size={16} />}
          {checking ? 'Leyendo el archivo…' : 'Comprobar idiomas'}
        </button>
      )}
    </div>
  );
}

interface Props {
  initial: Entry;
  account: Account;
  playing: boolean;
  back: () => void;
  changed: () => void;
  open: (item: Entry) => void;
  search: (query: string) => void;
  start: (item: Entry, episodes: Entry[], restart?: boolean) => void;
}

export function TitlePage({
  initial,
  account,
  playing,
  back,
  changed,
  open,
  search,
  start,
}: Props) {
  const series = initial.kind !== 'movie';
  const media = initial.seriesId ?? initial.id;
  const remote = account.kind === 'xtream' || account.kind === 'stremio';
  const [item, setItem] = useState<Entry>(
    initial.kind === 'episode'
      ? {
          ...initial,
          kind: 'series',
          id: media,
          title: initial.series ?? initial.title,
          label: initial.series ?? initial.title,
          metadata: {},
          description: null,
          category: '',
          position: 0,
          duration: 0,
        }
      : initial,
  );
  const [picking, pick] = useState<{ entry: Entry; restart: boolean } | null>(null);
  const [stremio, setStremio] = useState(false);
  const addons = account.streamAddons ?? [];
  function choose(entry: Entry) {
    pick({ entry, restart: false });
  }
  const [episodes, setEpisodes] = useState<Entry[]>([]);
  const [season, select] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, wait] = useState(remote && !initial.enriched);
  const [refresh, update] = useState(0);
  const handled = useRef(0);
  const notifyChange = useEffectEvent(changed);
  const [returned, setReturned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [saveError, setSaveError] = useState('');
  const backButton = useRef<HTMLButtonElement>(null);
  const kind = series ? 'series' : 'movie';

  useEffect(() => {
    backButton.current?.focus({ preventScroll: true });
  }, []);
  const reload = useCallback(async () => {
    const found = await api.title(account.id, kind, media);
    setItem(found.item);
    setEpisodes(found.episodes);
  }, [account.id, kind, media]);
  useEffect(() => {
    const controller = new AbortController();
    const active = () => !controller.signal.aborted;
    if (playing) return;
    const load = async () => {
      try {
        const cached = await api.title(account.id, kind, media);
        if (!active()) return;
        setItem(cached.item);
        setStremio(cached.stremio);
        setError('');
        setEpisodes(cached.episodes);
        if (remote && (!cached.item.enriched || refresh > handled.current)) {
          wait(true);
          handled.current = refresh;
          const fresh = await api.title(account.id, kind, media, true);
          if (!active()) return;
          setItem(fresh.item);
          setStremio(fresh.stremio);
          setEpisodes(fresh.episodes);
          notifyChange();
          setError('');
        }
      } catch (e) {
        if (active()) setError(message(e));
      } finally {
        if (active()) wait(false);
      }
    };
    void load();
    return () => {
      controller.abort();
    };
  }, [account.id, kind, media, playing, refresh, remote]);

  /** Run a change and read the page again. */
  async function apply(job: () => Promise<unknown>) {
    setSaving(true);
    setSaveError('');
    try {
      await job();
      await reload();
      changed();
    } catch (e) {
      setSaveError(message(e));
    } finally {
      setSaving(false);
    }
  }

  const m = item.metadata ?? {};
  const seasons = Array.from(new Set(episodes.map((e) => e.season ?? 1)));
  const latest = episodes.reduce<Entry | undefined>(
    (last, e) => ((e.played ?? 0) > (last?.played ?? 0) ? e : last),
    undefined,
  );
  const preferred =
    (!returned && initial.kind === 'episode'
      ? episodes.find((e) => e.id === initial.id)
      : undefined) ??
    (latest && finished(latest) ? episodes[episodes.indexOf(latest) + 1] : latest) ??
    episodes.find((e) => resumeAt(e) > 0) ??
    episodes.find((e) => e.season !== 0 && !finished(e)) ??
    episodes.find((e) => !finished(e)) ??
    episodes[0];
  const selected =
    season !== null && seasons.includes(season) ? season : (preferred?.season ?? seasons[0]);
  const list = episodes.filter((e) => (e.season ?? 1) === selected);
  const next = series
    ? (list.find((e) => e === preferred) ?? list.find((e) => resumeAt(e) > 0) ?? list[0])
    : item;
  const seen = series ? episodes.length > 0 && episodes.every(finished) : finished(item);
  function play(entry: Entry, restart = false) {
    if (stremio && addons.length && !entry.variant && !entry.stream) {
      pick({ entry, restart });
      return;
    }
    setReturned(true);
    select(null);
    start(entry, episodes, restart);
  }
  async function check() {
    if (!next) return;
    setChecking(true);
    await apply(() => api.probe(account.id, next));
    setChecking(false);
  }
  function link(site: 'imdb' | 'tmdb' | 'trailer') {
    setSaveError('');
    void api.openLink(account.id, item, site).catch((e: unknown) => {
      setSaveError(message(e));
    });
  }
  const year = item.year ?? m.year;
  const length = runtime(item);
  return (
    <main className="title-page" aria-label={item.title}>
      <section className="title-hero">
        <Art item={item} key={(m.backdrop ?? '') + (item.logo ?? '')} />
        <div className="heading title-nav">
          <button ref={backButton} onClick={back} aria-label="Volver">
            <ArrowLeft size={20} />
            Volver
          </button>
          {remote && (
            <button
              aria-label="Actualizar ficha"
              title="Actualizar ficha"
              disabled={busy}
              onClick={() => {
                update((n) => n + 1);
              }}
            >
              {busy ? <i className="spin" /> : <RefreshCw size={17} />}
            </button>
          )}
        </div>
        <div className="title-copy">
          <div className="eyebrow">{series ? 'Serie' : 'Película'}</div>
          <h2>{item.title}</h2>
          <div className="title-meta">
            {item.rating ? (
              <strong title={m.votes ? m.votes + ' votos' : undefined}>
                <Star size={16} fill="currentColor" />
                {decimal(item.rating)}
              </strong>
            ) : (
              m.stars && (
                <strong>
                  <Star size={16} fill="currentColor" />
                  {m.stars}/5
                </strong>
              )
            )}
            {year && <span>{year}</span>}
            {m.age && <span className="certificate">{m.age}</span>}
            {series && seasons.length > 0 && (
              <span>
                {seasons.length} {seasons.length === 1 ? 'temporada' : 'temporadas'}
              </span>
            )}
            {length && (
              <span>
                {length}
                {series ? ' / episodio' : ''}
              </span>
            )}
            {badges(series ? (next ?? item) : item).map((badge) => (
              <span className="certificate" key={badge}>
                {badge}
              </span>
            ))}
          </div>
          <div className="title-genre">{m.genre ?? item.category}</div>
          {m.tagline && <em>{m.tagline}</em>}
          {item.description && <p>{item.description}</p>}
          <Languages item={item} sample={next} checking={checking} check={() => void check()} />
          {next && resumeAt(next) > 0 && (
            <div className="title-progress">
              <progress value={next.position} max={next.duration} />
              {remaining(next)}
            </div>
          )}
          <div className="actions">
            {next && (
              <button
                className="primary"
                onClick={() => {
                  play(next);
                }}
              >
                <Play size={19} fill="currentColor" />
                {series
                  ? (resumeAt(next) ? 'Continuar ' : 'Ver ') +
                    (episodeLabel(next, false) || next.title)
                  : resumeAt(next)
                    ? 'Continuar · ' + time(next.position)
                    : 'Reproducir'}
              </button>
            )}
            {next && addons.length > 0 && (
              <button
                onClick={() => {
                  choose(next);
                }}
              >
                Fuentes
              </button>
            )}
            {!series && <Versions account={account.id} item={item} play={play} />}
            <button
              aria-pressed={item.favorite}
              disabled={saving}
              onClick={() => void apply(() => api.favorite(account.id, item))}
            >
              {item.favorite ? <BookmarkCheck size={19} /> : <BookmarkPlus size={19} />}Mi lista
            </button>
            {m.trailer && (
              <button
                title="Ver el tráiler en el navegador"
                onClick={() => {
                  link('trailer');
                }}
              >
                <Clapperboard size={19} />
                Tráiler
              </button>
            )}
            {next && resumeAt(next) > 0 && (
              <button
                className="round"
                title="Desde el principio"
                aria-label="Desde el principio"
                onClick={() => {
                  play(next, true);
                }}
              >
                <RotateCcw size={19} />
              </button>
            )}
            {(!series || episodes.length > 0) && (
              <button
                className="round"
                aria-pressed={seen}
                title={seen ? 'Marcar como no vista' : 'Marcar como vista'}
                aria-label={seen ? 'Marcar como no vista' : 'Marcar como vista'}
                disabled={saving}
                onClick={() => void apply(() => api.watched(account.id, item, !seen))}
              >
                <Check size={19} />
              </button>
            )}
          </div>
          {saveError && <p role="alert">{saveError}</p>}
          {error && !busy && (
            <p role="status">
              {error}{' '}
              <button
                className="plain"
                disabled={busy}
                onClick={() => {
                  update((n) => n + 1);
                }}
              >
                Reintentar
              </button>
            </p>
          )}
          {(m.imdb ?? m.tmdb) && (
            <div className="title-links">
              {m.imdb && (
                <button
                  className="plain"
                  onClick={() => {
                    link('imdb');
                  }}
                >
                  IMDb <ExternalLink size={14} />
                </button>
              )}
              {m.tmdb && (
                <button
                  className="plain"
                  onClick={() => {
                    link('tmdb');
                  }}
                >
                  TMDB <ExternalLink size={14} />
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      {series && !(error && !episodes.length) && (
        <Episodes
          account={account.id}
          episodes={episodes}
          choose={addons.length ? choose : undefined}
          season={selected}
          metadata={m}
          busy={busy}
          select={select}
          play={play}
          mark={(value, episode) =>
            void apply(() =>
              episode
                ? api.watched(account.id, episode, value)
                : api.watched(account.id, item, value, selected ?? null),
            )
          }
        />
      )}
      {picking && (
        <Streams
          title={item}
          item={picking.entry}
          addons={addons}
          stremio={stremio}
          close={() => {
            pick(null);
          }}
          play={(stream, torrent) => {
            pick(null);
            play({ ...picking.entry, stream, torrent }, picking.restart);
          }}
        />
      )}
      <TitleExtras account={account.id} item={item} sample={next} open={open} search={search} />
    </main>
  );
}
