// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Bookmark,
  Check,
  Plus,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  Info,
  Play,
  Shuffle,
  Star,
  Tv,
  X,
} from 'lucide-react';
import {
  concealed,
  visibleName,
  api,
  episodeLabel,
  finished,
  mediaKey,
  resumeAt,
  type Entry,
} from './api';
import { previewSize, type Shelf } from './discovery';
import { Flag, Flags } from './Flags';
import { current, elapsed, useNow, useOnAir } from './guide';
import { day, decimal, quality, remaining } from './labels';
import { Reaction } from './Presence';

interface Actions {
  account: number;
  open: (item: Entry) => void;
  resume: (item: Entry) => void;
}
const label = (e: Entry) =>
  ({ live: 'En directo', movie: 'Película', series: 'Serie', episode: 'Serie' })[e.kind];

/** Languages, resolution and sources over the artwork. */
function Marks({ item }: { item: Entry }) {
  const live = item.kind === 'live';
  const sharp = (item.height ?? 0) >= 2160;
  if (!item.audio.length && !sharp && !(live && (item.locale ?? item.sources > 1))) return null;
  return (
    <div className="marks">
      {live ? item.locale && <Flag code={item.locale} /> : <Flags codes={item.audio} />}
      {sharp && <b>{quality(item.height)}</b>}
      {live && item.sources > 1 && <b>{item.sources} fuentes</b>}
    </div>
  );
}

function Cover({ item, wide, progress }: { item: Entry; wide: boolean; progress?: number }) {
  const [failed, setFailed] = useState<string[]>([]);
  const Icon =
    item.kind === 'live'
      ? Tv
      : item.kind === 'series' || item.kind === 'episode'
        ? Clapperboard
        : Film;
  const src =
    !concealed(item) &&
    [wide ? item.metadata?.backdrop : null, item.logo, item.metadata?.backdrop].find(
      (url) => url && !failed.includes(url),
    );
  return (
    <div
      className={'poster ' + item.kind}
      data-cover={src || item.kind === 'live' ? undefined : true}
    >
      {src ? (
        <img
          loading="lazy"
          referrerPolicy="no-referrer"
          src={src}
          alt=""
          onError={() => {
            setFailed((old) => [...old, src]);
          }}
        />
      ) : (
        <>
          <Icon size={item.kind === 'live' ? 28 : 17} />
          <b aria-hidden="true">{item.series ?? visibleName(item)}</b>
        </>
      )}
      {item.favorite && <Bookmark className="marked" size={21} fill="currentColor" />}
      <Marks item={item} />
      {item.kind !== 'live' && finished(item) && (
        <span className="seen">
          <Check size={13} /> Visto
        </span>
      )}
      {(resumeAt(item) > 0 || progress !== undefined) && (
        <div className="track">
          <div
            style={{
              width: String(progress ?? (100 * item.position) / item.duration) + '%',
            }}
          />
        </div>
      )}
    </div>
  );
}

export function Score({ value }: { value: number | null | undefined }) {
  return value ? (
    <span className="score">
      <Star size={12} fill="currentColor" aria-hidden />
      {decimal(value)}
    </span>
  ) : null;
}

interface CardsProps extends Actions {
  items: Entry[];
  watching?: boolean;
  /** Show when each title was played. */
  dated?: boolean;
  remove?: ((item: Entry) => void) | undefined;
  removeLabel?: string;
}

export function Cards({
  account,
  items,
  open,
  resume,
  watching = false,
  dated = false,
  remove,
  removeLabel = 'Quitar',
}: CardsProps) {
  const air = useOnAir(
    account,
    items.filter((e) => e.kind === 'live').map((e) => e.id),
  );
  const now = useNow();
  return items.map((item) => {
    const name = item.series ?? visibleName(item);
    const { live } = current(air.get(item.id), now);
    const extra = [
      dated && item.played ? day(item.played) : null,
      item.series ? episodeLabel(item, !watching) : item.year,
      live?.title,
    ].filter(Boolean);
    if (watching) extra.push(resumeAt(item) ? remaining(item) : 'Siguiente episodio');
    return (
      <div className="tile" key={mediaKey(item)}>
        <button
          className="card"
          title={visibleName(item)}
          onClick={() => {
            open(item);
          }}
        >
          <Cover item={item} wide={watching} {...(live ? { progress: elapsed(live, now) } : {})} />
          <strong>{name}</strong>
          <small>
            {extra.join(' · ')}
            {!watching && <Score value={item.rating} />}
            {!extra.length && !item.rating && (item.category || label(item))}
          </small>
        </button>
        {watching && (
          <button
            className="quick-play"
            aria-label={'Continuar ' + name}
            onClick={() => {
              resume(item);
            }}
          >
            <Play size={16} fill="currentColor" />
          </button>
        )}
        {remove && (
          <button
            className="quick-remove"
            aria-label={removeLabel + ' ' + name}
            title={removeLabel}
            onClick={() => {
              remove(item);
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>
    );
  });
}

export function Rail({
  row,
  all,
  remove,
  ...actions
}: { row: Shelf; all: () => void; remove?: (item: Entry) => void } & Actions) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const watching = row.kind.startsWith('continue');
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const measure = () => {
      if (!node.clientWidth) return;
      const left = node.scrollLeft > 2;
      const right = node.scrollWidth - node.clientWidth - node.scrollLeft > 2;
      setEdges((old) => (old.left === left && old.right === right ? old : { left, right }));
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(node);
    node.addEventListener('scroll', measure);
    return () => {
      observer?.disconnect();
      node.removeEventListener('scroll', measure);
    };
  }, [row.items]);
  function scroll(direction: number) {
    const node = ref.current;
    if (!node) return;
    const step =
      node.children[1] instanceof HTMLElement
        ? node.children[1].offsetLeft - (node.firstElementChild as HTMLElement).offsetLeft
        : node.clientWidth;
    if (!step) return;
    node.scrollBy({ left: direction * step * Math.max(1, Math.floor(node.clientWidth / step)) });
  }
  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('.card');
    const index = Array.from(buttons).findIndex((b) =>
      b.parentElement?.contains(event.target as Node),
    );
    if (index < 0) return;
    event.preventDefault();
    const i =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : index + (event.key === 'ArrowRight' ? 1 : -1);
    buttons[i]?.focus();
    buttons[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  return (
    <section
      className={'rail' + (watching ? ' watching' : row.kind === 'live' ? ' broadcast' : '')}
      aria-label={row.name}
    >
      <div className="heading">
        <h3>{row.name}</h3>
        <div className="rail-tools">
          {!row.closed && (
            <button className="plain" aria-label={'Ver todo · ' + row.name} onClick={all}>
              Ver todo <ChevronRight size={15} />
            </button>
          )}
          {(edges.left || edges.right) && (
            <>
              <button
                aria-label={'Anterior · ' + row.name}
                disabled={!edges.left}
                onClick={() => {
                  scroll(-1);
                }}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                aria-label={'Siguiente · ' + row.name}
                disabled={!edges.right}
                onClick={() => {
                  scroll(1);
                }}
              >
                <ChevronRight size={18} />
              </button>
            </>
          )}
        </div>
      </div>
      <div className="strip" ref={ref} onKeyDown={keyboard}>
        <Cards
          items={row.items}
          watching={watching}
          remove={watching ? remove : undefined}
          removeLabel="Quitar de Continuar viendo"
          {...actions}
        />
        {!row.closed &&
          (!row.total || row.total > row.items.length) &&
          row.items.length >= previewSize && (
            <button className="end-tile" onClick={all}>
              Ver todo <ChevronRight size={18} />
            </button>
          )}
      </div>
    </section>
  );
}

function Artwork({ item }: { item: Entry }) {
  const [failed, mark] = useState<string[]>([]);
  const backdrop = item.metadata?.backdrop;
  const src = !concealed(item) && [backdrop, item.logo].find((url) => url && !failed.includes(url));
  if (!src) return null;
  const vertical = src !== backdrop;
  return (
    <div className={'billboard-art' + (vertical ? ' portrait' : '')}>
      {vertical && <img alt="" className="blur" referrerPolicy="no-referrer" src={src} />}
      <img
        alt=""
        referrerPolicy="no-referrer"
        src={src}
        onError={() => {
          mark((old) => [...old, src]);
        }}
      />
    </div>
  );
}

interface BillboardProps extends Actions {
  items: Entry[];
  /** The provider can complete titles that came without artwork or synopsis. */
  remote: boolean;
  /** Hidden behind a search, a title page or the player, so it asks for nothing. */
  active: boolean;
  save: (item: Entry) => void;
  surprise?: (() => void) | undefined;
}

export function Billboard({
  account,
  items,
  remote,
  active,
  open,
  resume,
  save,
  surprise,
}: BillboardProps) {
  const [selection, choose] = useState('');
  const [details, complete] = useState<Map<string, Entry>>(() => new Map());
  const listed = items.find((e) => mediaKey(e) === selection) ?? items[0];
  const key = listed && mediaKey(listed);
  const pending =
    remote && active && listed && !listed.enriched && !details.has(mediaKey(listed))
      ? listed
      : null;
  useEffect(() => {
    if (!pending || (pending.kind !== 'movie' && pending.kind !== 'series')) return;
    let alive = true;
    const kind = pending.kind;
    // Wait a moment, so moving through the selection does not ask for every title.
    const timer = setTimeout(() => {
      void api
        .title(account, kind, pending.id, true)
        .then((found) => {
          if (alive) complete((old) => new Map(old).set(mediaKey(pending), found.item));
        })
        .catch(() => undefined);
    }, 400);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [account, pending]);
  if (!listed) return null;
  const full = key ? details.get(key) : undefined;
  const item = full ? { ...full, favorite: listed.favorite } : listed;
  const m = item.metadata ?? {};
  const more = item.kind === 'series';
  const genres = m.genre ?? item.category;
  return (
    <section className="billboard" aria-label="Destacados">
      <Artwork item={item} key={mediaKey(item) + (m.backdrop ?? '')} />
      <div className="eyebrow">
        {label(item)}
        {resumeAt(item) > 0 ? ' · Continuar viendo' : ''}
      </div>
      <h2>{item.series ?? visibleName(item)}</h2>
      <div className="billboard-meta">
        <Score value={item.rating} />
        {item.year && <span>{item.year}</span>}
        {m.age && <span className="certificate">{m.age}</span>}
        {(item.height ?? 0) >= 720 && <span className="certificate">{quality(item.height)}</span>}
        <Flags codes={item.audio} limit={5} />
        {genres && <span className="genres">{genres}</span>}
      </div>
      {(item.series ?? item.description) && (
        <p>{item.series ? episodeLabel(item) : item.description}</p>
      )}
      <div className="actions">
        <button
          className="primary"
          data-remote-action=""
          onClick={() => {
            if (more) open(item);
            else resume(item);
          }}
        >
          <Play size={18} fill="currentColor" />
          {more ? 'Ver episodios' : resumeAt(item) ? 'Continuar' : 'Reproducir'}
        </button>
        <button
          aria-pressed={item.favorite}
          onClick={() => {
            save(item);
          }}
        >
          <Reaction key={key} on={item.favorite}>
            {item.favorite ? <Check size={18} /> : <Plus size={18} />}
          </Reaction>
          Favoritos
        </button>
        {!more && item.kind !== 'live' && (
          <button
            data-remote-action=""
            onClick={() => {
              open(item);
            }}
          >
            <Info size={19} />
            Más información
          </button>
        )}
        {surprise && (
          <button
            className="surprise"
            aria-label="Sorpréndeme"
            title="Sorpréndeme con un título al azar"
            onClick={surprise}
          >
            <Shuffle size={18} />
          </button>
        )}
      </div>
      {items.length > 1 && (
        <div className="feature-nav">
          {items.map((e) => (
            <button
              key={mediaKey(e)}
              aria-label={'Destacar ' + visibleName(e)}
              aria-pressed={e === listed}
              onClick={() => {
                choose(mediaKey(e));
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
