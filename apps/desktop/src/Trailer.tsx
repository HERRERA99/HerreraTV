// SPDX-License-Identifier: GPL-3.0-or-later
// YouTube plays in its own frame. The page drives it with the messages of the IFrame API, so
// no script from YouTube runs here. Nothing about a trailer reaches the viewing history.
import { profileKey, personalStorage } from './preferences';
import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from 'react';
import { ExternalLink, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import './trailer.css';

const HOST = 'https://www.youtube-nocookie.com';
/**
 * Milliseconds without an answer before giving up: while the frame downloads, and once it has
 * loaded, when it is either the player or the error page of the browser.
 */
const PATIENCE = 12_000;
const ANSWER = 5000;

const gone = 'Este tráiler ya no existe o es privado.';
// YouTube gives the same code for a video that cannot be embedded and for one that is gone.
const barred = 'Este tráiler no se puede ver aquí: ya no existe o solo se ve en YouTube.';
const reasons: Record<number, string> = {
  2: gone,
  5: 'YouTube no puede reproducir este tráiler.',
  100: gone,
  101: barred,
  150: barred,
  153: 'YouTube solo permite verlo en su página.',
};
const offline = 'No se pudo cargar el tráiler. Revisa tu conexión.';

const PLAYING = 1;
const BUFFERING = 3;
const ENDED = 0;

interface Message {
  event?: string;
  info?: number | { playerState?: number; currentTime?: number; muted?: boolean } | null;
}

function parse(data: unknown): Message | null {
  try {
    return typeof data === 'string' ? (JSON.parse(data) as Message | null) : null;
  } catch {
    return null;
  }
}

export function Trailer({
  title,
  video,
  close,
  browse,
}: {
  title: string;
  /** YouTube identifier. */
  video: string;
  close: () => void;
  /** Open it in the browser instead. */
  browse: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const position = useRef(0);
  const valid = /^[\w-]{11}$/.test(video);
  const [failure, fail] = useState(valid ? '' : gone);
  const [attempt, retry] = useState(0);
  const [loaded, load] = useState(false);
  const [ready, start] = useState(false);
  const [playing, play] = useState(false);
  const [muted, mute] = useState(false);

  function post(message: object) {
    frame.current?.contentWindow?.postMessage(
      JSON.stringify({ ...message, id: 'trailer', channel: 'widget' }),
      HOST,
    );
  }
  function command(func: string, ...args: unknown[]) {
    post({ event: 'command', func, args });
  }

  const receive = useEffectEvent((e: MessageEvent) => {
    if (e.origin !== HOST || e.source !== frame.current?.contentWindow) return;
    const message = parse(e.data);
    if (!message) return;
    const { event, info } = message;
    if (event === 'onError') {
      fail(reasons[Number(info)] ?? 'No se puede reproducir este tráiler.');
      return;
    }
    if (event === 'onReady') {
      command('setVolume', Number(personalStorage().getItem(profileKey('volume')) ?? 65));
      for (const name of ['onError', 'onStateChange']) command('addEventListener', name);
    }
    start(true);
    if (!info || typeof info !== 'object') return;
    if (info.currentTime !== undefined) position.current = info.currentTime;
    if (info.muted !== undefined) mute(info.muted);
    if (info.playerState === undefined) return;
    play(info.playerState === PLAYING || info.playerState === BUFFERING);
    if (info.playerState === ENDED) close();
  });
  const greet = useEffectEvent(() => {
    post({ event: 'listening' });
  });
  const expire = useEffectEvent(() => {
    fail(offline);
  });
  // A click in the frame takes the keyboard with it. Escape must keep closing the trailer.
  const reclaim = useEffectEvent(() => {
    if (document.activeElement === frame.current) toggle.current?.focus();
  });

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    const listen = (e: MessageEvent) => {
      receive(e);
    };
    const blur = () => {
      setTimeout(() => {
        reclaim();
      }, 0);
    };
    window.addEventListener('message', listen);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('message', listen);
      window.removeEventListener('blur', blur);
      el?.close();
    };
  }, []);
  useEffect(() => {
    if (!failure) toggle.current?.focus();
  }, [failure]);
  useEffect(() => {
    if (failure || ready) return;
    // The frame only speaks after being greeted, and says nothing while it loads.
    const hello = setInterval(() => {
      greet();
    }, 250);
    const limit = setTimeout(
      () => {
        expire();
      },
      loaded ? ANSWER : PATIENCE,
    );
    return () => {
      clearInterval(hello);
      clearTimeout(limit);
    };
  }, [failure, loaded, ready, attempt]);

  function flip() {
    play(!playing);
    command(playing ? 'pauseVideo' : 'playVideo');
  }
  function silence() {
    mute(!muted);
    command(muted ? 'unMute' : 'mute');
  }
  function keyboard(e: KeyboardEvent) {
    if (!ready || failure || e.ctrlKey || e.altKey || e.metaKey) return;
    const key = e.key.toLowerCase();
    if (key === 'k' || key === 'mediaplaypause') flip();
    else if (key === 'm') silence();
    else if (key === 'arrowleft' || key === 'arrowright') {
      position.current = Math.max(0, position.current + (key === 'arrowright' ? 10 : -10));
      command('seekTo', position.current, true);
    } else return;
    e.preventDefault();
  }

  const source = [
    HOST + '/embed/' + video + '?autoplay=1&enablejsapi=1&playsinline=1&rel=0&hl=es',
    'origin=' + encodeURIComponent(location.origin),
  ].join('&');
  return (
    <dialog
      className="trailer"
      ref={dialog}
      aria-label={'Tráiler de ' + title}
      onCancel={close}
      onKeyDown={keyboard}
    >
      <header>
        <h2>
          <small>Tráiler</small>
          {title}
        </h2>
        {!failure && (
          <>
            <button
              ref={toggle}
              aria-label={playing ? 'Pausar tráiler' : 'Reproducir tráiler'}
              aria-disabled={!ready}
              title={(playing ? 'Pausar' : 'Reproducir') + ' (K)'}
              onClick={() => {
                if (ready) flip();
              }}
            >
              {playing ? (
                <Pause size={19} fill="currentColor" />
              ) : (
                <Play size={19} fill="currentColor" />
              )}
            </button>
            <button
              aria-label={muted ? 'Activar sonido' : 'Silenciar'}
              aria-disabled={!ready}
              title={(muted ? 'Activar sonido' : 'Silenciar') + ' (M)'}
              onClick={() => {
                if (ready) silence();
              }}
            >
              {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
            </button>
          </>
        )}
        <button aria-label="Cerrar tráiler" title="Cerrar (Esc)" onClick={close}>
          <X size={20} />
        </button>
      </header>
      <div className="screen">
        {failure ? (
          <>
            <p role="alert">{failure}</p>
            <div className="actions">
              {failure === offline && (
                <button
                  className="primary"
                  autoFocus
                  onClick={() => {
                    fail('');
                    load(false);
                    start(false);
                    retry(attempt + 1);
                  }}
                >
                  <RotateCcw size={18} />
                  Reintentar
                </button>
              )}
              {valid && (
                <button autoFocus={failure !== offline} onClick={browse}>
                  <ExternalLink size={18} />
                  Abrir en YouTube
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            {!ready && (
              <p role="status">
                <i className="spin" /> Cargando tráiler…
              </p>
            )}
            <iframe
              key={attempt}
              ref={frame}
              className={ready ? 'ready' : undefined}
              onLoad={() => {
                load(true);
              }}
              title={'Vídeo del tráiler de ' + title}
              src={source}
              tabIndex={-1}
              allow="autoplay; encrypted-media; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation"
            />
          </>
        )}
      </div>
      {!failure && (
        <small className="hint">K pausa · ← → avanzan 10 s · M silencia · Esc cierra</small>
      )}
    </dialog>
  );
}
