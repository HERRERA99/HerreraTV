// SPDX-License-Identifier: GPL-3.0-or-later
// libmpv draws on a native surface behind this transparent page. See ADR-0002.
import { profileKey, personalStorage } from './preferences';
import { LiveQueue } from './Channels';
import { invoke } from '@tauri-apps/api/core';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type MouseEvent,
  type RefObject,
} from 'react';
import {
  ArrowLeft,
  Bookmark,
  CalendarDays,
  Captions,
  Info,
  Layers,
  ListVideo,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings2,
  SkipBack,
  SkipForward,
  Tv,
  Volume1,
  Volume2,
  VolumeX,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  api,
  concealed,
  visibleName,
  episodeLabel,
  message,
  resumeAt,
  time,
  unchosen,
  type Entry,
  type Listing,
  type Track,
} from './api';
import { Option, Tool } from './controls';
import { Flag } from './Flags';
import { trackName } from './labels';
import { normalize, playerCodes } from './languages';
import { useSchedule } from './guide';
import { reportFailure } from './links';
import { Airing, Schedule, SourceList } from './LivePanels';
import { preferences } from './preferences';
import { Presence, Reaction } from './Presence';
import {
  onCommand,
  useRemoteStatus,
  type RemoteChoice,
  type RemoteCommand,
  type RemotePlaying,
} from './remote';
import { diagnose, switched, type Status } from './stream';
import { HealthIcon, StreamStats, type Reading } from './StreamStats';
import './player.css';

export interface Queue {
  item: Entry;
  items: Entry[];
  index: number;
  listing: Listing | undefined;
  /** Resume position in seconds. */
  start: number;
}
interface Props {
  account: number;
  queue: Queue;
  close: () => void;
  /** Whether a title has other sources to offer. */
  choosable: (item: Entry) => boolean;
  /** Close the player and choose another source. */
  choose: (queue: Queue) => void;
}

const IDLE = 3000;
const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
let serial = 0;
// Survive channel changes, but not an application restart.
let silenced = false;
let filled = false;
let measured = false;
// Tracks picked by the viewer win over the preferences until the application closes.
let heard = '';
let read = '';
function prefersTrack(kind: Track['kind'], lang: string, off: boolean) {
  const code = normalize(lang);
  if (off) read = 'no';
  else if (code && kind === 'sub') read = playerCodes(code);
  else if (code) heard = playerCodes(code);
}
const storedVolume = () =>
  Math.min(100, Math.max(0, Number(personalStorage().getItem(profileKey('volume')) ?? 65)));

function control(session: number, action: string, value?: number) {
  return invoke<Status | null>('control', { action, session, value });
}

/** Buttons keep focus for keyboard users only, so Space always pauses after a click. */
const keepFocus = (e: MouseEvent) => {
  e.preventDefault();
};

export function Player({ account, queue, close, choosable, choose }: Props) {
  const [current, advance] = useState(queue);
  const [attempt, retry] = useState(0);
  // The channel watched before this one, to jump between two of them.
  const [previous, remember] = useState<Queue | null>(null);
  function change(next: Queue) {
    remember(current);
    advance(next);
  }
  const remote = !!useRemoteStatus()?.address;
  useEffect(() => {
    if (!remote) return;
    return () => {
      void api.remotePlaying(null).catch(() => undefined);
    };
  }, [remote]);
  return (
    <Playback
      key={JSON.stringify([current.item.kind, current.item.id, attempt])}
      account={account}
      queue={current}
      close={close}
      choosable={choosable}
      choose={choose}
      change={change}
      previous={previous}
      retry={(start) => {
        advance((q) => ({ ...q, start }));
        retry((a) => a + 1);
      }}
    />
  );
}

type Panel = 'tracks' | 'queue' | 'settings' | 'sources' | 'schedule';
interface Flash {
  key: number;
  Icon: LucideIcon;
  text: string;
  side: 'left' | 'center' | 'right';
}

function Playback({
  account,
  queue,
  close,
  choosable,
  choose: reselect,
  change,
  previous,
  retry,
}: Props & {
  change: (q: Queue) => void;
  previous: Queue | null;
  retry: (start: number) => void;
}) {
  const { item, items, index, listing, start } = queue;
  const live = item.kind === 'live';
  const [favorite, mark] = useState(item.favorite);
  const [status, update] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [tip, hint] = useState('');
  const [awake, setAwake] = useState(true);
  const [opened, setPanel] = useState<Panel | null>(null);
  const [drag, scrub] = useState<number | null>(null);
  const [target, aim] = useState<number | null>(null);
  const [preview, hover] = useState<number | null>(null);
  const [volume, setVolume] = useState(storedVolume);
  const [muted, setMuted] = useState(() => silenced);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [dismissed, dismiss] = useState(false);
  const [sources, offer] = useState<Entry[]>([]);
  const [metrics, measure] = useState(() => measured);
  const [readings, chart] = useState<Reading[]>([]);
  const schedule = useSchedule(account, item);
  const idle = useRef(0);
  const pendingClick = useRef(0);
  const session = useRef(0);
  const aimed = useRef(0);
  const closed = useRef(false);
  const root = useRef<HTMLElement>(null);

  const playing = status?.state === 'playing';
  const paused = status?.state === 'paused';
  const ended = status?.state === 'ended';
  const duration = status?.duration ?? 0;
  const position = drag ?? target ?? status?.position ?? start;
  const started = !!status?.height || duration > 0;
  const ready = playing || paused || (started && status?.state === 'loading');
  const canSeek = !!status?.seekable && ready;
  const waiting = !error && !ended && !playing && !paused;
  const finished = !!error || ended;
  const panel = ended ? null : opened;
  const canBack = index > 0 || !!listing?.offset;
  const canNext =
    index < items.length - 1 ||
    (!!listing &&
      (listing.total === undefined
        ? items.length === listing.limit
        : listing.offset + items.length < listing.total));
  const next = item.kind === 'episode' ? items[index + 1] : undefined;
  const left = duration - position;
  const upNext = !!next && playing && duration > 120 && left < 30 && !dismissed;
  const full = !!status?.fullscreen;
  const hidden = playing && !awake && !panel && !tip && drag === null;
  const { health, text: condition } = diagnose(status, live);
  const source = sources[status?.source ?? 0];

  const sleep = useEffectEvent(() => {
    setAwake(false);
  });
  function wake() {
    setAwake(true);
    clearTimeout(idle.current);
    idle.current = window.setTimeout(() => {
      setAwake(false);
    }, IDLE);
  }
  useEffect(() => {
    idle.current = window.setTimeout(() => {
      sleep();
    }, IDLE);
    root.current?.focus();
    return () => {
      clearTimeout(idle.current);
      clearTimeout(pendingClick.current);
    };
  }, []);

  function show(Icon: LucideIcon, text = '', side: Flash['side'] = 'center') {
    setFlash((old) => ({ key: (old?.key ?? 0) + 1, Icon, text, side }));
  }
  function action(name: string, value?: number) {
    void control(session.current, name, value).catch(() => {
      hint('Control no disponible');
    });
  }
  function togglePause() {
    if (!playing && !paused) return;
    wake();
    show(paused ? Play : Pause);
    update((s) => s && { ...s, state: paused ? 'playing' : 'paused' });
    action('pause');
  }
  function toggleMute() {
    wake();
    silenced = !muted;
    setMuted(silenced);
    show(silenced ? VolumeX : Volume2, silenced ? 'Silencio' : String(volume) + '%');
    action('mute');
  }
  function toggleStats() {
    wake();
    measured = !metrics;
    measure(measured);
  }
  function choose(index: number) {
    if (index === status?.source) return;
    update((s) => s && { ...s, source: index, state: 'reconnecting' });
    action('source', index);
  }
  function pick(kind: Track['kind'], id: number) {
    const tracks = status?.tracks ?? [];
    prefersTrack(kind, tracks.find((t) => t.kind === kind && t.id === id)?.lang ?? '', id < 0);
    update(
      (s) =>
        s && {
          ...s,
          tracks: s.tracks.map((t) => (t.kind === kind ? { ...t, selected: t.id === id } : t)),
        },
    );
    action(kind, id);
  }
  function goBack() {
    if (previous && live && previous.item.kind === 'live') change(previous);
  }
  function toggleFull() {
    wake();
    action('fullscreen');
  }
  function exit(then = close) {
    closed.current = true;
    void control(session.current, 'exit').catch(() => undefined);
    then();
  }
  function seek(n: number) {
    if (!canSeek) return;
    const value = Math.min(Math.max(0, duration - 1), Math.max(0, n));
    wake();
    aimed.current = Date.now();
    aim(value);
    action('seek', value);
  }
  function jump(seconds: number) {
    if (!canSeek) return;
    const back = seconds < 0;
    show(back ? RotateCcw : RotateCw, String(Math.abs(seconds)) + ' s', back ? 'left' : 'right');
    seek(position + seconds);
  }
  function adjust(n: number, feedback = true) {
    const value = Math.round(Math.min(100, Math.max(0, n)));
    wake();
    setVolume(value);
    personalStorage().setItem(profileKey('volume'), String(value));
    if (feedback) show(value ? (value < 50 ? Volume1 : Volume2) : VolumeX, String(value) + '%');
    if (muted && value) {
      silenced = false;
      setMuted(false);
      action('mute');
    }
    action('volume', value);
  }
  function setFill(value: boolean) {
    filled = value;
    update((s) => s && { ...s, fill: value });
    action('fill', Number(value));
  }
  async function save() {
    try {
      await api.favorite(account, { ...item, favorite });
      mark(!favorite);
      hint(favorite ? 'Quitado de Favoritos' : 'Añadido a Favoritos');
    } catch (e) {
      hint(message(e));
    }
  }
  function select(i: number, list = items, page = listing) {
    const entry = list[i];
    if (!entry || closed.current) return;
    if (entry.kind === item.kind && entry.id === item.id) {
      setPanel(null);
      return;
    }
    // Coming back to this episode later in the same session resumes where it was left.
    const seen = { ...item, position: ended ? duration : position, duration };
    change({
      item: entry,
      items: list.map((e) => (e === item ? seen : e)),
      index: i,
      listing: page,
      start: resumeAt(entry),
    });
  }
  async function step(direction: number) {
    const i = index + direction;
    if (items[i]) {
      select(i);
      return;
    }
    if (!listing || listing.offset + direction * listing.limit < 0) return;
    const page = { ...listing, offset: listing.offset + direction * listing.limit };
    try {
      const result = await api.browse(account, page);
      if (!result.items.length) {
        hint('Último canal');
        return;
      }
      select(direction > 0 ? 0 : result.items.length - 1, result.items, {
        ...page,
        total: result.total,
      });
    } catch (e) {
      hint(message(e));
    }
  }
  function toggle(name: Panel) {
    wake();
    setPanel(panel === name ? null : name);
  }
  // Wait out the double click, or every fullscreen toggle would also flash a pause.
  function clickStage() {
    clearTimeout(pendingClick.current);
    if (panel) {
      setPanel(null);
      return;
    }
    pendingClick.current = window.setTimeout(togglePause, 230);
  }

  const receive = useEffectEvent((s: Status) => {
    if (s.error || s.state === 'error') {
      setError(message(s.error === 'source' && !live ? 'link' : (s.error ?? 'player')));
      reportFailure(item, s.error);
    }
    if (
      target !== null &&
      (Date.now() - aimed.current > 4000 ||
        (Date.now() - aimed.current > 300 && Math.abs(s.position - target) < 3))
    )
      aim(null);
    if (s.switches > (status?.switches ?? 0) && s.sources > 1)
      hint(switched(s, sources[s.source]?.label ?? ''));
    const { speed, buffer, uptime } = s.stats;
    if (uptime && uptime !== status?.stats.uptime)
      chart((old) => [...old.slice(-59), { speed, buffer }]);
    update(s);
  });
  useEffect(() => {
    if (!tip) return;
    const timer = setTimeout(() => {
      hint('');
    }, 2600);
    return () => {
      clearTimeout(timer);
    };
  }, [tip]);
  useEffect(() => {
    closed.current = false;
    const token = ++serial;
    session.current = token;
    let disposed = false;
    let last: Status | null = null;
    let recorded: Status | null = null;
    let checkpoint = 0;
    let pollTimer = 0;
    let listed = false;
    function persist(s: Status) {
      checkpoint = Date.now();
      void api.progress(account, item, live ? 0 : s.position, live ? 0 : s.duration).catch(() => {
        if (!disposed) hint('No se pudo guardar el progreso');
      });
    }
    function failure(e: unknown) {
      if (disposed) return;
      setError(message(e));
      reportFailure(item, e);
    }
    async function poll() {
      if (disposed) return;
      try {
        const s = await control(token, 'status');
        // React may have disposed this session while the request was pending.
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        if (disposed || !s) return;
        if (s.state === 'playing' || s.state === 'paused') {
          recorded = s;
          const stopped = s.state === 'paused' && last?.state !== 'paused';
          if (!checkpoint || (!live && (Date.now() - checkpoint > 10000 || stopped))) persist(s);
        } else if (s.state === 'ended' && recorded) {
          recorded = { ...recorded, position: recorded.duration };
          persist(recorded);
        }
        // Files know their languages better than the catalog does.
        if (
          !item.stream &&
          !live &&
          !listed &&
          s.tracks.some((t) => t.kind === 'audio' && normalize(t.lang))
        ) {
          listed = true;
          const tags = (kind: Track['kind']) =>
            s.tracks
              .filter((t) => t.kind === kind)
              .map((t) => normalize(t.lang))
              .filter(Boolean)
              .join(',');
          void api.saveTracks(account, item, tags('audio'), tags('sub')).catch(() => undefined);
        }
        receive(s);
        last = s;
        if (!['error', 'ended'].includes(s.state))
          pollTimer = window.setTimeout(() => void poll(), 250);
      } catch (e) {
        failure(e);
      }
    }
    function flush() {
      if (recorded && !live) persist(recorded);
    }
    window.addEventListener('pagehide', flush);
    const initial = window.setTimeout(() => {
      const choice = preferences();
      const wanted = choice.subtitles;
      const request = {
        id: account,
        kind: item.kind,
        media: item.id,
        ...(item.stream ? { stream: item.stream } : {}),
        ...(item.variant ? { variant: item.variant } : {}),
        session: token,
        volume: storedVolume(),
        muted: silenced,
        start,
        auto: choice.auto,
        audio: heard || playerCodes(choice.language),
        subtitles: read || (wanted && wanted !== 'no' ? playerCodes(wanted) : wanted),
      };
      void api
        .play(request)
        .then(async (found) => {
          if (disposed) return;
          offer(found);
          if (filled) await control(token, 'fill', 1);
          void poll();
        })
        .catch(failure);
    }, 0);
    return () => {
      disposed = true;
      closed.current = true;
      clearTimeout(initial);
      clearTimeout(pollTimer);
      window.removeEventListener('pagehide', flush);
      flush();
      void control(token, 'stop').catch(() => undefined);
    };
  }, [account, item, live, start]);

  const shortcuts = useEffectEvent((e: KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    const vertical = k === 'arrowup' ? -1 : k === 'arrowdown' ? 1 : 0;
    const focused = e.target instanceof HTMLElement ? e.target : null;
    if (k === 'tab' || k === 'enter' || (k === ' ' && focused instanceof HTMLButtonElement)) {
      wake();
      return;
    }
    if (panel && vertical) {
      const options = [
        ...(root.current?.querySelectorAll<HTMLElement>('.panel button, .panel [role=listbox]') ??
          []),
      ];
      const from = focused ? options.indexOf(focused) : -1;
      options[(from + vertical + options.length) % options.length]?.focus();
    } else if (k === 'escape') {
      if (panel) setPanel(null);
      else if (full) toggleFull();
      else exit();
    } else if (k === 'f') toggleFull();
    else if (k === 'm') toggleMute();
    else if (k === ' ' || k === 'k') togglePause();
    else if (vertical) adjust(volume - vertical * 5);
    else if (k === 'arrowleft' || k === 'arrowright') {
      const direction = k === 'arrowright' ? 1 : -1;
      if (live) void step(direction);
      else jump(direction * 10);
    } else if (k === 'pageup' || k === 'pagedown') void step(k === 'pagedown' ? 1 : -1);
    else if (k === 'n' && canNext) void step(1);
    else if (k === 'c') toggle('tracks');
    else if (k === 'i') toggleStats();
    else if (k === 's' && sources.length > 1) toggle('sources');
    else if (k === 'g' && schedule.list.length) toggle('schedule');
    else if (k === 'backspace' && live) goBack();
    else if (k === 'mediaplaypause') togglePause();
    else if (k === 'mediastop') exit();
    else if (k === 'mediatracknext') {
      if (canNext) void step(1);
    } else if (k === 'mediatrackprevious') {
      if (canBack) void step(-1);
    } else return;
    e.preventDefault();
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      shortcuts(e);
    }
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const heading = item.kind === 'episode' ? (item.series ?? item.title) : item.title;
  const caption =
    item.kind === 'episode' ? episodeLabel(item) : (schedule.live?.title ?? item.category);

  const obey = useEffectEvent(({ action: name, value }: RemoteCommand) => {
    if (name === 'play' && paused) togglePause();
    else if (name === 'pause' && playing) togglePause();
    else if (name === 'mute' && muted !== (value === 1)) toggleMute();
    else if (name === 'volume') adjust(value ?? volume);
    else if (name === 'seek') seek(value ?? position);
    else if (name === 'jump') jump(value ?? 0);
    else if (name === 'next' && canNext) void step(1);
    else if (name === 'previous' && canBack) void step(-1);
    else if (name === 'fullscreen') toggleFull();
    else if (name === 'source' && value !== null && value < sources.length) {
      wake();
      choose(value);
    } else if (name === 'audio' && value !== null) pick('audio', value);
    else if (name === 'subtitles' && value !== null) pick('sub', value);
  });
  useEffect(
    () =>
      onCommand((command) => {
        obey(command);
      }),
    [],
  );
  // A second of precision is enough for the phone and avoids a message per poll.
  const remote = !!useRemoteStatus()?.address;
  const shared = JSON.stringify({
    title: heading,
    caption,
    live,
    state: error ? 'error' : (status?.state ?? 'loading'),
    position: Math.floor(position),
    duration: Math.floor(duration),
    volume,
    muted,
    canSeek,
    canNext,
    canBack,
    fullscreen: full,
    sources: sources.slice(0, 30).map((s) => s.label.slice(0, 80)),
    source: status?.source ?? 0,
    audio: choices(status?.tracks ?? [], 'audio'),
    subtitles: choices(status?.tracks ?? [], 'sub'),
  } satisfies RemotePlaying);
  useEffect(() => {
    if (remote) void api.remotePlaying(JSON.parse(shared) as RemotePlaying).catch(() => undefined);
  }, [remote, shared]);
  const percent = (n: number) => String(duration ? Math.min(100, (n * 100) / duration) : 0) + '%';
  const level = muted ? 0 : volume;
  return (
    <section
      ref={root}
      tabIndex={-1}
      className={
        'theater' +
        (hidden ? ' immersive' : '') +
        (status && started && !finished ? ' showing' : '') +
        (panel ? ' browsing' : '')
      }
      aria-label="Reproductor"
      onMouseMove={(e) => {
        // Chromium also emits synthetic moves when the content under the cursor changes.
        if (e.movementX || e.movementY) wake();
      }}
      onFocus={wake}
    >
      <div
        className="stage"
        onClick={clickStage}
        onDoubleClick={() => {
          clearTimeout(pendingClick.current);
          toggleFull();
        }}
        onWheel={(e) => {
          if (!finished) adjust(volume + (e.deltaY < 0 ? 5 : -5));
        }}
      />
      <div className="shade" aria-hidden />

      {waiting && (
        <div className="waiting" role="status">
          <i className="ring" />
          {!started && <strong>{heading}</strong>}
          {status?.state === 'reconnecting' ? (
            <small>
              {status.sources > 1 && status.switches
                ? 'Probando la fuente ' +
                  String(status.source + 1) +
                  ' de ' +
                  String(status.sources)
                : 'Reconectando' +
                  (status.retries > 1 ? ' · intento ' + String(status.retries) : '')}
            </small>
          ) : (
            !started &&
            (item.torrent ? (
              <small>Preparando torrent · Esperando datos de otros pares…</small>
            ) : (
              caption && <small>{caption}</small>
            ))
          )}
        </div>
      )}
      {flash && !finished && (
        <div className={'flash ' + flash.side} key={flash.key} aria-hidden>
          <span>
            <flash.Icon size={38} />
          </span>
          {flash.text && <b>{flash.text}</b>}
        </div>
      )}

      <header className="bar">
        <Tool
          title="Volver"
          className="below start"
          onClick={() => {
            exit();
          }}
        >
          <ArrowLeft />
        </Tool>
        <div className="now">
          <strong>{heading}</strong>
          {caption && <small>{caption}</small>}
        </div>
        <Tool
          title={favorite ? 'Quitar de Favoritos' : 'Añadir a Favoritos'}
          className="below end"
          active={favorite}
          onClick={() => void save()}
        >
          <Reaction on={favorite}>
            <Bookmark fill={favorite ? 'currentColor' : 'none'} />
          </Reaction>
        </Tool>
      </header>

      {finished && (
        <Finish
          title={error ? 'No se puede reproducir' : heading}
          detail={error || (next ? '' : 'Has llegado al final')}
          next={error ? undefined : next}
          advance={() => void step(1)}
          again={() => {
            retry(error && !live ? (status?.position ?? start) : 0);
          }}
          failed={!!error}
          other={
            error && choosable(item)
              ? () => {
                  exit(() => {
                    const position = status?.position ?? start;
                    reselect({ ...queue, item: unchosen(item), start: position || start });
                  });
                }
              : undefined
          }
          exit={() => {
            exit();
          }}
        />
      )}

      {upNext && (
        <div className="upnext">
          <button className="light" onMouseDown={keepFocus} onClick={() => void step(1)}>
            <SkipForward size={19} fill="currentColor" />
            Siguiente episodio
          </button>
          <Tool
            title="Ocultar"
            onClick={() => {
              dismiss(true);
            }}
          >
            <X size={18} />
          </Tool>
        </div>
      )}

      <Presence>
        {metrics && status && !finished && (
          <StreamStats
            status={status}
            readings={readings}
            health={health}
            text={condition}
            live={live}
            source={source?.label}
            close={toggleStats}
          />
        )}
      </Presence>

      <Presence>
        {panel === 'sources' ? (
          <SourceList
            sources={sources}
            selected={status?.source ?? 0}
            choose={choose}
            auto={(value) => {
              action('auto', Number(value));
            }}
          />
        ) : panel === 'schedule' ? (
          <Schedule
            list={schedule.list}
            now={schedule.now}
            close={() => {
              setPanel(null);
            }}
          />
        ) : panel === 'tracks' ? (
          <Tracks tracks={status?.tracks ?? []} pick={pick} />
        ) : panel === 'settings' ? (
          <section className="panel popover" aria-label="Ajustes de reproducción">
            {!live && (
              <div>
                <h3>Velocidad</h3>
                {speeds.map((speed) => (
                  <Option
                    key={speed}
                    selected={status?.speed === speed}
                    onClick={() => {
                      update((s) => s && { ...s, speed });
                      action('speed', speed);
                    }}
                  >
                    {speed === 1 ? 'Normal' : String(speed).replace('.', ',') + '×'}
                  </Option>
                ))}
              </div>
            )}
            <div>
              <h3>Imagen</h3>
              <Option
                selected={!status?.fill}
                onClick={() => {
                  setFill(false);
                }}
              >
                Original
              </Option>
              <Option
                selected={!!status?.fill}
                onClick={() => {
                  setFill(true);
                }}
              >
                Llenar pantalla
              </Option>
              {!!status?.height && (
                <p>
                  <Info size={15} />
                  {status.width} × {status.height}
                </p>
              )}
            </div>
          </section>
        ) : panel === 'queue' ? (
          <QueuePanel
            account={account}
            listing={listing}
            title={live ? (listing?.category ?? '') || 'Canales' : (item.series ?? 'Episodios')}
            items={items}
            index={index}
            select={select}
            close={() => {
              setPanel(null);
            }}
          />
        ) : null}
      </Presence>

      {!finished && (
        <footer className="bar">
          {!live && (
            <div className="timeline">
              <div className="seek">
                <div className="track">
                  <i style={{ width: percent(status?.buffered ?? 0) }} />
                  <b style={{ width: percent(position) }} />
                </div>
                <span className="thumb" style={{ left: percent(position) }} />
                <input
                  aria-label="Posición"
                  aria-valuetext={time(position) + ' de ' + time(duration)}
                  type="range"
                  min={0}
                  max={duration || 1}
                  step={0.1}
                  disabled={!canSeek}
                  value={Math.min(duration, position)}
                  onChange={(e) => {
                    scrub(Number(e.target.value));
                  }}
                  onMouseMove={(e) => {
                    const box = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.min(1, Math.max(0, (e.clientX - box.x) / box.width));
                    hover(ratio * duration);
                  }}
                  onMouseLeave={() => {
                    hover(null);
                  }}
                  onPointerUp={(e) => {
                    seek(Number(e.currentTarget.value));
                    scrub(null);
                    root.current?.focus();
                  }}
                  onPointerCancel={() => {
                    scrub(null);
                  }}
                />
                {preview !== null && canSeek && (
                  <output style={{ left: percent(drag ?? preview) }}>
                    {time(drag ?? preview)}
                  </output>
                )}
              </div>
              <span className="left">{duration ? time(left) : '--:--'}</span>
            </div>
          )}
          {live && schedule.live && <Airing live={schedule.live} now={schedule.now} />}
          <div className="transport">
            <div>
              <button
                className="tool start"
                aria-label={paused ? 'Reproducir' : 'Pausar'}
                data-tip={paused ? 'Reproducir (Espacio)' : 'Pausar (Espacio)'}
                disabled={!playing && !paused}
                onMouseDown={keepFocus}
                onClick={togglePause}
              >
                {paused ? (
                  <Play size={34} fill="currentColor" />
                ) : (
                  <Pause size={34} fill="currentColor" />
                )}
              </button>
              {!live && (
                <>
                  <Tool
                    title="Retroceder 10 segundos"
                    className="ten"
                    disabled={!canSeek}
                    onClick={() => {
                      jump(-10);
                    }}
                  >
                    <RotateCcw size={30} />
                    <small>10</small>
                  </Tool>
                  <Tool
                    title="Avanzar 10 segundos"
                    className="ten"
                    disabled={!canSeek}
                    onClick={() => {
                      jump(10);
                    }}
                  >
                    <RotateCw size={30} />
                    <small>10</small>
                  </Tool>
                </>
              )}
              {live && (
                <>
                  <Tool
                    title="Canal anterior (←)"
                    disabled={!canBack}
                    onClick={() => void step(-1)}
                  >
                    <SkipBack fill="currentColor" />
                  </Tool>
                  <Tool
                    title="Canal siguiente (→)"
                    disabled={!canNext}
                    onClick={() => void step(1)}
                  >
                    <SkipForward fill="currentColor" />
                  </Tool>
                </>
              )}
              <div className="volume">
                <Tool title={muted ? 'Activar sonido (M)' : 'Silenciar (M)'} onClick={toggleMute}>
                  {!level ? <VolumeX /> : level < 50 ? <Volume1 /> : <Volume2 />}
                </Tool>
                <input
                  type="range"
                  aria-label="Volumen"
                  value={level}
                  min={0}
                  max={100}
                  style={{
                    background:
                      'linear-gradient(to right,#fff ' + String(level) + '%,#ffffff55 0%)',
                  }}
                  onChange={(e) => {
                    adjust(Number(e.target.value), false);
                  }}
                  onPointerUp={() => {
                    root.current?.focus();
                  }}
                />
              </div>
              {live && (playing || paused) && (
                <span className={'onair' + (paused ? ' behind' : '')}>
                  {paused ? 'En pausa' : 'En directo'}
                </span>
              )}
              {schedule.next && <span className="following">Después: {schedule.next.title}</span>}
            </div>
            <div>
              {item.kind === 'episode' && canNext && (
                <Tool title="Siguiente episodio (N)" onClick={() => void step(1)}>
                  <SkipForward fill="currentColor" />
                </Tool>
              )}
              <Tool title={'Estado: ' + condition + ' (I)'} active={metrics} onClick={toggleStats}>
                <HealthIcon health={health} />
              </Tool>
              {sources.length > 1 && (
                <Tool
                  title={'Fuentes (S) · ' + String(sources.length)}
                  active={panel === 'sources'}
                  onClick={() => {
                    toggle('sources');
                  }}
                >
                  <Layers />
                </Tool>
              )}
              {!!schedule.list.length && (
                <Tool
                  title="Programación (G)"
                  active={panel === 'schedule'}
                  onClick={() => {
                    toggle('schedule');
                  }}
                >
                  <CalendarDays />
                </Tool>
              )}
              {(items.length > 1 || !!listing?.offset) && (
                <Tool
                  title={live ? 'Canales' : 'Episodios'}
                  active={panel === 'queue'}
                  onClick={() => {
                    toggle('queue');
                  }}
                >
                  {live ? <Tv /> : <ListVideo />}
                </Tool>
              )}
              <Tool
                title="Audio y subtítulos (C)"
                active={panel === 'tracks'}
                onClick={() => {
                  toggle('tracks');
                }}
              >
                <Captions />
              </Tool>
              <Tool
                title={live ? 'Imagen' : 'Velocidad e imagen'}
                active={panel === 'settings'}
                onClick={() => {
                  toggle('settings');
                }}
              >
                <Settings2 />
              </Tool>
              <Tool
                title={full ? 'Salir (F)' : 'Pantalla completa (F)'}
                className="end"
                onClick={toggleFull}
              >
                {full ? <Minimize /> : <Maximize />}
              </Tool>
            </div>
          </div>
        </footer>
      )}
      {tip && (
        <div className="toast" role="status">
          {tip}
        </div>
      )}
    </section>
  );
}

/** The tracks as the phone lists them. */
function choices(tracks: Track[], kind: Track['kind']): RemoteChoice[] {
  return tracks
    .filter((t) => t.kind === kind)
    .slice(0, 40)
    .map((t, i) => ({ id: t.id, label: trackName(t, i).slice(0, 80), selected: t.selected }));
}

function Tracks({
  tracks,
  pick,
}: {
  tracks: Track[];
  pick: (kind: Track['kind'], id: number) => void;
}) {
  const audio = tracks.filter((t) => t.kind === 'audio');
  const subtitles = tracks.filter((t) => t.kind === 'sub');
  return (
    <section className="panel popover" aria-label="Audio y subtítulos">
      <div>
        <h3>Audio</h3>
        {!audio.length && <p>Sin pistas de audio</p>}
        {audio.map((t, i) => (
          <Option
            key={t.id}
            selected={t.selected}
            onClick={() => {
              pick('audio', t.id);
            }}
          >
            {normalize(t.lang) && <Flag code={normalize(t.lang)} />}
            {trackName(t, i)}
          </Option>
        ))}
      </div>
      <div>
        <h3>Subtítulos</h3>
        <Option
          selected={!subtitles.some((t) => t.selected)}
          onClick={() => {
            pick('sub', -1);
          }}
        >
          Desactivados
        </Option>
        {subtitles.map((t, i) => (
          <Option
            key={t.id}
            selected={t.selected}
            onClick={() => {
              pick('sub', t.id);
            }}
          >
            {normalize(t.lang) && <Flag code={normalize(t.lang)} />}
            {trackName(t, i)}
          </Option>
        ))}
      </div>
    </section>
  );
}

function QueuePanel({
  account,
  listing,
  title,
  items,
  index,
  select,
  close,
}: {
  account: number;
  listing: Listing | undefined;
  title: string;
  items: Entry[];
  index: number;
  select: (i: number, list?: Entry[], page?: Listing) => void;
  close: () => void;
}) {
  const current: RefObject<HTMLButtonElement | null> = useRef(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'center' });
  }, []);
  return (
    <section className="panel drawer" aria-label={title}>
      <div className="heading">
        <h3>{title}</h3>
        <Tool title="Cerrar" className="below end" onClick={close}>
          <X size={20} />
        </Tool>
      </div>
      {listing ? (
        <LiveQueue
          account={account}
          listing={listing}
          selected={listing.offset + index}
          select={select}
        />
      ) : (
        <div className="list">
          {items.map((entry, i) => (
            <button
              key={entry.kind + entry.id}
              ref={i === index ? current : undefined}
              aria-current={i === index ? 'true' : undefined}
              onMouseDown={keepFocus}
              onClick={() => {
                select(i);
              }}
            >
              <span className={'thumbnail ' + entry.kind}>
                <Tv size={20} aria-hidden />
                {!concealed(entry) && entry.logo && (
                  <img
                    key={entry.logo}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    src={entry.logo}
                    alt=""
                    onError={(e) => {
                      e.currentTarget.hidden = true;
                    }}
                  />
                )}
              </span>
              <span>
                {visibleName(entry)}
                {entry.kind === 'episode' && <small>{episodeLabel(entry, false)}</small>}
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

const COUNTDOWN = 8;
function Finish({
  title,
  detail,
  next,
  advance,
  again,
  failed,
  other,
  exit,
}: {
  title: string;
  detail: string;
  next: Entry | undefined;
  advance: () => void;
  again: () => void;
  failed: boolean;
  other: (() => void) | undefined;
  exit: () => void;
}) {
  const [left, tick] = useState(COUNTDOWN);
  const [held, hold] = useState(false);
  const go = useEffectEvent(advance);
  const counting = !!next && !held;
  useEffect(() => {
    if (!counting) return;
    const timer = setTimeout(() => {
      if (left > 1) tick(left - 1);
      else go();
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [counting, left]);
  return (
    <div className="finish" role={failed ? 'alert' : undefined}>
      {next && <small>Siguiente episodio{counting ? ' en ' + String(left) + ' s' : ''}</small>}
      <h2>{next ? visibleName(next) : title}</h2>
      {detail && <p>{detail}</p>}
      {next && <p>{episodeLabel(next, false)}</p>}
      <div className="actions">
        {next ? (
          <button className="light" autoFocus onClick={advance}>
            <Play size={18} fill="currentColor" />
            Reproducir
          </button>
        ) : other ? (
          <>
            <button className="light" autoFocus onClick={other}>
              <ListVideo size={18} />
              Elegir otra fuente
            </button>
            <button onClick={again}>
              <RotateCcw size={18} />
              Reintentar
            </button>
          </>
        ) : (
          <button className="light" autoFocus onClick={again}>
            <RotateCcw size={18} />
            {failed ? 'Reintentar' : 'Volver a ver'}
          </button>
        )}
        {counting ? (
          <button
            onClick={() => {
              hold(true);
            }}
          >
            Cancelar
          </button>
        ) : (
          <button onClick={exit}>Volver</button>
        )}
      </div>
    </div>
  );
}
