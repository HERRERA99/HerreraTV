// SPDX-License-Identifier: GPL-3.0-or-later
// Choose the guide channel of a channel whose automatic match is missing or wrong.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, RotateCcw, Search, X } from 'lucide-react';
import { api, message, type Entry, type GuideChannel, type GuideMatch } from './api';
import { WindowList } from './Channels';
import { linkGuide, useGuideVersion } from './guide';

export function MatchDialog({
  account,
  item,
  guide,
  close,
}: {
  account: number;
  item: Entry;
  guide: GuideMatch | null;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const open = useRef(false);
  const version = useGuideVersion();
  const [query, search] = useState(item.title);
  const [found, show] = useState<{ query: string; list: GuideChannel[] } | null>(null);
  const [busy, wait] = useState(false);
  const [status, report] = useState('');
  const [error, fail] = useState('');
  // Closing before the node leaves the page gives the focus back to the grid.
  useLayoutEffect(() => {
    const el = dialog.current;
    open.current = true;
    el?.showModal();
    input.current?.select();
    return () => {
      open.current = false;
      el?.close();
    };
  }, []);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      void api
        .guideChannels(query)
        .then((list) => {
          if (alive) show({ query, list });
        })
        .catch((e: unknown) => {
          if (alive) fail(message(e));
        });
    }, 120);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, version]);

  async function link(target: GuideChannel | null) {
    if (busy) return;
    wait(true);
    fail('');
    let saved = '';
    try {
      await linkGuide(account, item, target, () => {
        saved = 'La corrección está guardada. ';
        report('Corrección guardada. Descargando sus programas…');
      });
      // The dialog may be gone, and another one open, when the download ends.
      if (open.current) close();
    } catch (e) {
      report('');
      fail(saved + message(e));
      wait(false);
    }
  }
  const list = found?.list ?? [];
  return (
    <dialog className="streams match" ref={dialog} onCancel={close} aria-label="Corregir guía">
      <header className="stream-line">
        <div>
          <small>Corregir guía</small>
          <h2>{item.title}</h2>
          <p>
            {guide
              ? 'Ahora usa ' +
                guide.name +
                ' (' +
                guide.source +
                ')' +
                (guide.manual ? ', elegida por ti.' : ', asignada automáticamente.')
              : 'Este canal no tiene guía asignada.'}
            {guide && !guide.active && ' Su fuente está desactivada.'}
          </p>
        </div>
        <button aria-label="Cerrar" onClick={close}>
          <X size={20} />
        </button>
      </header>
      <label>
        <Search size={18} />
        <input
          ref={input}
          aria-label="Buscar en la guía"
          placeholder="Nombre del canal en la guía"
          value={query}
          onChange={(e) => {
            search(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowDown') return;
            e.preventDefault();
            dialog.current?.querySelector<HTMLElement>('[role=listbox]')?.focus();
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {found && !list.length ? (
        <p>
          {found.query.trim()
            ? 'Ningún canal de la guía se llama así. Prueba con menos palabras.'
            : 'Las fuentes activas no tienen canales de guía. Pulsa Actualizar guía en Ajustes.'}
        </p>
      ) : (
        <WindowList
          key={found?.query}
          label="Canales de la guía"
          count={list.length}
          height={56}
          choose={(i) => {
            const target = list[i];
            if (target) void link(target);
          }}
          row={(i) => {
            const channel = list[i];
            if (!channel) return null;
            const chosen = guide?.account === channel.account && guide.channel === channel.channel;
            return (
              <>
                <span className="stationTitle">
                  <strong>{channel.name}</strong>
                  <small>
                    {[
                      channel.source,
                      channel.channel,
                      channel.current && 'Ahora: ' + channel.current,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                {chosen && <Check size={17} aria-label="En uso" />}
              </>
            );
          }}
        />
      )}
      {guide?.manual && (
        <button
          disabled={busy}
          onClick={() => {
            void link(null);
          }}
        >
          <RotateCcw size={17} />
          Volver a la automática
        </button>
      )}
    </dialog>
  );
}
