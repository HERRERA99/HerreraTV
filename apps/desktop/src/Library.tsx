// SPDX-License-Identifier: GPL-3.0-or-later
import { shouldGoBack } from './navigation';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  Trophy,
  Bookmark,
  CalendarDays,
  Clapperboard,
  Film,
  History,
  House,
  Search,
  Settings2,
  Tv,
  X,
} from 'lucide-react';
import {
  api,
  mediaKey,
  resumeAt,
  types,
  type Account,
  type Entry,
  type Filter,
  type Listing,
} from './api';
import { Sports } from './Sports';
import { CustomLists } from './CustomLists';
import { Browse, type Seed } from './Browse';
import { SearchPage } from './SearchPage';
import { useRemoteLink } from './remote';
import { TitlePage } from './TitlePage';
import { Channels } from './Channels';
import { Guide } from './GuideGrid';
import { Brand } from './Welcome';
import { useSteering } from './pads';
import { Player, type Queue } from './Player';
import { Presence } from './Presence';
import { SourcePicker } from './Streams';

const sections = {
  sports: 'Deportes',
  home: 'Inicio',
  guide: 'Guía',
  ...types,
  favorites: 'Mis listas',
  settings: 'Ajustes',
};
type View = 'sports' | Filter | 'home' | 'guide' | 'settings';
const nav: [View, typeof Tv][] = [
  ['home', House],
  ['live', Tv],
  ['guide', CalendarDays],
  ['movie', Film],
  ['series', Clapperboard],
  ['sports', Trophy],
  ['favorites', Bookmark],
  ['recent', History],
  ['', Search],
  ['settings', Settings2],
];
interface Props {
  profile: string;
  account: Account;
  settings: ReactNode;
  /** Shown over every section, except during playback. */
  offer: ReactNode;
  generation: number;
  notice: string;
  dismiss: () => void;
}
export function Library({ profile, account, settings, offer, generation, notice, dismiss }: Props) {
  const [view, setView] = useState<View>('home');
  const [revision, reload] = useState(0);
  const [navigation, reset] = useState(0);
  const [seed, plant] = useState<Seed>({});
  // Titles opened from other titles, so Back returns through each of them.
  const [trail, follow] = useState<Entry[]>([]);
  const detail = trail.at(-1) ?? null;
  const [playing, play] = useState<Queue | null>(null);
  // Playback that waits for a source.
  const [asking, ask] = useState<Queue | null>(null);
  const main = useRef<HTMLElement>(null);
  const opening = useRef(false);
  // What had the focus before choosing a source and playing.
  const launcher = useRef<HTMLElement | null>(null);
  const id = account.id;
  useSteering();
  useRemoteLink((item, items) => {
    if (opening.current) return;
    play(null);
    ask(null);
    void start(item, items);
  }, generation);
  const origin = useRef<{ button: HTMLElement | null; scroll: number } | null>(null);
  function visit(item: Entry) {
    if (!detail)
      origin.current = {
        button: document.activeElement instanceof HTMLElement ? document.activeElement : null,
        scroll: main.current?.scrollTop ?? 0,
      };
    follow([...trail, item]);
  }
  function back() {
    follow((old) => old.slice(0, -1));
  }
  useLayoutEffect(() => {
    if (!detail && origin.current && main.current) {
      main.current.scrollTop = origin.current.scroll;
      origin.current.button?.focus({ preventScroll: true });
      origin.current = null;
    }
  }, [detail]);
  const busy = !!playing || !!asking;
  useLayoutEffect(() => {
    if (busy) return;
    if (document.activeElement === document.body) launcher.current?.focus({ preventScroll: true });
    launcher.current = null;
  }, [busy]);
  useEffect(() => {
    if (!detail || playing) return;
    const key = (event: KeyboardEvent) => {
      if (shouldGoBack(event)) {
        event.preventDefault();
        back();
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('keydown', key);
    };
  }, [detail, playing]);

  function navigate(next: View, start: Seed = {}) {
    origin.current = null;
    follow([]);
    plant(start);
    setView(next);
    reset((n) => n + 1);
    if (main.current) main.current.scrollTop = 0;
  }

  const choosable = (item: Entry) =>
    item.kind !== 'live' && (item.sources > 1 || !!account.streamAddons?.length);
  function launch(queue: Queue) {
    if (document.activeElement instanceof HTMLElement) launcher.current = document.activeElement;
    if (!queue.item.variant && choosable(queue.item)) ask(queue);
    else play(queue);
  }

  async function start(item: Entry, items: Entry[], listing?: Listing, fromStart = false) {
    if (opening.current) return;
    if (item.kind === 'episode' && item.seriesId && !items.some((x) => x.seriesId && x !== item)) {
      // History only knows this episode. Load its siblings so the next one can follow.
      opening.current = true;
      items = await api
        .title(id, 'series', item.seriesId)
        .then((result) => result.episodes)
        .catch(() => [item]);
      opening.current = false;
    }
    const filtered = items.filter((x) => x.kind === item.kind);
    const list = filtered.some((x) => x.id === item.id) ? filtered : [item];
    launch({
      item,
      items: list,
      index: list.findIndex((x) => x.id === item.id),
      listing,
      start: fromStart ? 0 : resumeAt(item),
    });
  }
  const browse =
    view === 'live' ||
    view === 'guide' ||
    view === 'settings' ||
    view === 'sports' ||
    view === '' ? null : (
      <Browse
        key={navigation}
        id={id}
        remote={account.kind === 'xtream' || account.kind === 'stremio'}
        seed={seed}
        view={view}
        revision={revision + generation}
        active={!detail && !playing}
        main={main}
        scroll={(y) => {
          if (main.current) main.current.scrollTop = y;
        }}
        visit={visit}
        play={(item, items, listing) => void start(item, items, listing)}
        navigate={navigate}
        changed={() => {
          reload((n) => n + 1);
        }}
      />
    );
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
            <b>{profile[0]?.toUpperCase()}</b>
            <span>
              {profile}
              <small>Gestionar fuentes</small>
            </span>
          </button>
        </aside>
        {detail && (
          <TitlePage
            key={String(trail.length) + mediaKey(detail)}
            account={account}
            initial={detail}
            playing={!!playing}
            back={back}
            open={visit}
            search={(query) => {
              navigate('', { query });
            }}
            changed={() => {
              reload((n) => n + 1);
            }}
            start={(item, episodes, restart) => void start(item, episodes, undefined, restart)}
          />
        )}
        <main ref={main} hidden={!!detail}>
          {notice && (
            <div className="notice" role="status">
              {notice}
              <button
                aria-label="Cerrar aviso"
                onClick={() => {
                  dismiss();
                }}
              >
                <X size={17} />
              </button>
            </div>
          )}
          {view === 'live' ? (
            <Channels
              account={id}
              revision={revision + generation}
              play={(item, items, listing) => void start(item, items, listing)}
            />
          ) : view === 'guide' ? (
            <Guide
              account={id}
              revision={revision + generation}
              active={!playing}
              play={(item, items, listing) => void start(item, items, listing)}
            />
          ) : view === 'sports' ? (
            <Sports
              id={id}
              revision={revision + generation}
              play={(e, items) => void start(e, items)}
            />
          ) : view === '' ? (
            <SearchPage
              key={navigation}
              id={id}
              seed={seed}
              revision={revision + generation}
              active={!detail && !playing}
              scroll={(y) => {
                if (main.current) main.current.scrollTop = y;
              }}
              visit={visit}
              play={(item, items, listing) => void start(item, items, listing)}
            />
          ) : view === 'settings' ? (
            <section className="page">{settings}</section>
          ) : view === 'favorites' ? (
            <CustomLists open={visit} revision={revision + generation}>
              {browse}
            </CustomLists>
          ) : (
            browse
          )}
        </main>
        {offer}
      </div>
      <Presence>
        {asking && (
          <SourcePicker
            account={account}
            item={asking.item}
            start={asking.start}
            close={() => {
              ask(null);
            }}
            play={(item) => {
              // Keep the choice in the queue, for coming back to this episode.
              const items = asking.items.map((e, i) => (i === asking.index ? item : e));
              ask(null);
              play({ ...asking, item, items });
            }}
          />
        )}
      </Presence>
      {playing && (
        <Player
          key={mediaKey(playing.item)}
          account={id}
          queue={playing}
          close={() => {
            play(null);
            reload((n) => n + 1);
          }}
          choosable={choosable}
          choose={(queue) => {
            play(null);
            ask(queue);
            reload((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
