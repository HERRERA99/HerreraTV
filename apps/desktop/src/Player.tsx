// SPDX-License-Identifier: GPL-3.0-or-later
// libmpv draws on a native surface behind this transparent page. See ADR-0002.
import { invoke } from '@tauri-apps/api/core';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  ArrowLeft,
  Bookmark,
  Captions,
  Check,
  Info,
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
  episodeLabel,
  message,
  resumeAt,
  time,
  trackName,
  type Entry,
  type Listing,
  type Track,
} from './api';
import './player.css';

interface Status {
  state: 'loading' | 'playing' | 'paused' | 'ended' | 'error' | 'reconnecting';
  volume: number;
  muted: boolean;
  fullscreen: boolean;
  seekable: boolean;
  fill: boolean;
  speed: number;
  position: number;
  duration: number;
  buffered: number;
  retries: number;
  width: number;
  height: number;
  error: string | null;
  tracks: Track[];
}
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
}

const IDLE = 3000;
const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
let serial = 0;
// Survive channel changes, but not an application restart.
let silenced = false;
let filled = false;
const storedVolume = () => Math.min(100, Math.max(0, Number(localStorage.getItem('volume') ?? 65)));

function control(session: number, action: string, value?: number) {
  return invoke<Status | null>('control', { action, session, value });
}

/** Buttons keep focus for keyboard users only, so Space always pauses after a click. */
const keepFocus = (e: MouseEvent) => {
  e.preventDefault();
};

function Tool({
  title,
  children,
  onClick,
  disabled = false,
  active = false,
  className = '',
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      className={'tool ' + className + (active ? ' active' : '')}
      aria-label={title}
      data-tip={title}
      onMouseDown={keepFocus}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

function Option({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button className="option" aria-pressed={selected} onMouseDown={keepFocus} onClick={onClick}>
      <Check size={17} aria-hidden />
      {children}
    </button>
  );
}

export function Player({ account, queue, close }: Props) {
  const [current, change] = useState(queue);
  const [attempt, retry] = useState(0);
  return (
    <Playback
      key={JSON.stringify([current.item.kind, current.item.id, attempt])}
      account={account}
      queue={current}
      close={close}
      change={change}
      retry={(start) => {
        change((q) => ({ ...q, start }));
        retry((a) => a + 1);
      }}
    />
  );
}

type Panel = 'tracks' | 'queue' | 'settings';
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
  change,
  retry,
}: Props & { change: (q: Queue) => void; retry: (start: number) => void }) {
  const { item, items, index, listing, start } = queue;
  const live = item.kind === 'live';
  const [favorite, mark] = useState(item.favorite);
  const [status, update] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const [tip, hint] = useState('');
  const [awake, setAwake] = useState(true);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [drag, scrub] = useState<number | null>(null);
  const [target, aim] = useState<number | null>(null);
  const [preview, hover] = useState<number | null>(null);
  const [volume, setVolume] = useState(storedVolume);
  const [muted, setMuted] = useState(() => silenced);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [dismissed, dismiss] = useState(false);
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
  const canBack = index > 0 || !!listing?.offset;
  const canNext = index < items.length - 1 || (!!listing && items.length === listing.limit);
  const next = item.kind === 'episode' ? items[index + 1] : undefined;
  const left = duration - position;
  const upNext = !!next && playing && duration > 120 && left < 30 && !dismissed;
  const full = !!status?.fullscreen;
  const hidden = playing && !awake && !panel && !tip && drag === null;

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
  function toggleFull() {
    wake();
    action('fullscreen');
  }
  function exit() {
    closed.current = true;
    void control(session.current, 'exit').catch(() => undefined);
    close();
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
    localStorage.setItem('volume', String(value));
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
      hint(favorite ? 'Quitado de Mi lista' : 'Añadido a Mi lista');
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
      select(direction > 0 ? 0 : result.items.length - 1, result.items, page);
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
    if (s.error || s.state === 'error') setError(message(s.error ?? 'player'));
    if (
      target !== null &&
      (Date.now() - aimed.current > 4000 ||
        (Date.now() - aimed.current > 300 && Math.abs(s.position - target) < 3))
    )
      aim(null);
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
    function persist(s: Status) {
      checkpoint = Date.now();
      void api.progress(account, item, live ? 0 : s.position, live ? 0 : s.duration).catch(() => {
        if (!disposed) hint('No se pudo guardar el progreso');
      });
    }
    function failure(e: unknown) {
      if (!disposed) setError(message(e));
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
      const request = {
        id: account,
        kind: item.kind,
        media: item.id,
        session: token,
        volume: storedVolume(),
        muted: silenced,
        start,
      };
      void invoke('play', { request })
        .then(async () => {
          if (disposed) return;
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
    const focused = e.target instanceof HTMLButtonElement ? e.target : null;
    if (k === 'tab' || k === 'enter' || (k === ' ' && focused)) {
      wake();
      return;
    }
    if (panel && vertical) {
      const options = [...(root.current?.querySelectorAll<HTMLElement>('.panel button') ?? [])];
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
    else return;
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
  const caption = item.kind === 'episode' ? episodeLabel(item) : item.category;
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
            <small>Reconectando · intento {status.retries} de 3</small>
          ) : (
            !started && caption && <small>{caption}</small>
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
        <Tool title="Volver" className="below start" onClick={exit}>
          <ArrowLeft />
        </Tool>
        <div className="now">
          <strong>{heading}</strong>
          {caption && <small>{caption}</small>}
        </div>
        <Tool
          title={favorite ? 'Quitar de Mi lista' : 'Añadir a Mi lista'}
          className="below end"
          active={favorite}
          onClick={() => void save()}
        >
          <Bookmark fill={favorite ? 'currentColor' : 'none'} />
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
          exit={exit}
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

      {panel === 'tracks' && (
        <Tracks tracks={status?.tracks ?? []} select={action} changed={update} />
      )}
      {panel === 'settings' && (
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
      )}
      {panel === 'queue' && (
        <QueuePanel
          title={live ? (listing?.category ?? '') || 'Canales' : (item.series ?? 'Episodios')}
          items={items}
          index={index}
          select={select}
          close={() => {
            setPanel(null);
          }}
        />
      )}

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
            </div>
            <div>
              {item.kind === 'episode' && canNext && (
                <Tool title="Siguiente episodio (N)" onClick={() => void step(1)}>
                  <SkipForward fill="currentColor" />
                </Tool>
              )}
              {items.length > 1 && (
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

function Tracks({
  tracks,
  select,
  changed,
}: {
  tracks: Track[];
  select: (name: string, id: number) => void;
  changed: (update: (s: Status | null) => Status | null) => void;
}) {
  const audio = tracks.filter((t) => t.kind === 'audio');
  const subtitles = tracks.filter((t) => t.kind === 'sub');
  function pick(kind: Track['kind'], id: number) {
    changed(
      (s) =>
        s && {
          ...s,
          tracks: s.tracks.map((t) => (t.kind === kind ? { ...t, selected: t.id === id } : t)),
        },
    );
    select(kind, id);
  }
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
            {trackName(t, i)}
          </Option>
        ))}
      </div>
    </section>
  );
}

function QueuePanel({
  title,
  items,
  index,
  select,
  close,
}: {
  title: string;
  items: Entry[];
  index: number;
  select: (i: number) => void;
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
              {entry.logo && (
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
              {entry.title}
              {entry.kind === 'episode' && <small>{episodeLabel(entry, false)}</small>}
            </span>
          </button>
        ))}
      </div>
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
  exit,
}: {
  title: string;
  detail: string;
  next: Entry | undefined;
  advance: () => void;
  again: () => void;
  failed: boolean;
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
      <h2>{next ? next.title : title}</h2>
      {detail && <p>{detail}</p>}
      {next && <p>{episodeLabel(next, false)}</p>}
      <div className="actions">
        {next ? (
          <button className="light" autoFocus onClick={advance}>
            <Play size={18} fill="currentColor" />
            Reproducir
          </button>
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
