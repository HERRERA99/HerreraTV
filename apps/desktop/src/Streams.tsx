// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  api,
  episodeLabel,
  message,
  type Addon,
  type Candidate,
  type Choice,
  type Entry,
} from './api';

interface Props {
  stremio: boolean;
  title: Entry;
  item: Entry;
  addons: Addon[];
  play: (key: number, torrent: boolean) => void;
  close: () => void;
}

function Provider({
  addon,
  item,
  video,
  play,
}: { addon: Addon; video: string } & Pick<Props, 'item' | 'play'>) {
  const [rows, setRows] = useState<Choice[]>([]);
  const [error, fail] = useState('');
  const [busy, wait] = useState(true);
  const [retry, again] = useState(0);
  useEffect(() => {
    let current = true;
    void api
      .addonChoices(addon.id, item, video)
      .then((data) => {
        if (current) setRows(data);
      })
      .catch((e: unknown) => {
        if (current) fail(message(e));
      })
      .finally(() => {
        if (current) wait(false);
      });
    return () => {
      current = false;
    };
  }, [addon.id, item, video, retry]);
  return (
    <section>
      <h3>{addon.name}</h3>
      {busy ? (
        <p role="status">Buscando fuentes…</p>
      ) : rows.length ? (
        rows.map((row, i) => (
          <button
            className="stream-row"
            key={row.key}
            onClick={() => {
              play(row.key, row.torrent);
            }}
          >
            <strong>{row.torrent ? 'Torrent' : 'Directo'}</strong>
            <span>{row.label || 'Fuente ' + String(i + 1)}</span>
          </button>
        ))
      ) : (
        <div className="stream-line">
          <p>{error || 'Sin resultados para este título.'}</p>
          <button
            onClick={() => {
              wait(true);
              fail('');
              again(retry + 1);
            }}
          >
            Reintentar
          </button>
        </div>
      )}
    </section>
  );
}

const imdb = /^tt\d{1,12}$/;
export function Streams({ title, item, addons, play, close, stremio }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const storage = 'imdb:' + title.kind + ':' + title.id;
  const [id, identify] = useState(() => {
    const v = localStorage.getItem(storage) ?? title.metadata?.imdb ?? '';
    return imdb.test(v) ? v : stremio ? 'native' : '';
  });
  const [name, edit] = useState(title.title);
  const [results, list] = useState<Candidate[]>([]);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const episode = item.kind === 'episode';
  const [season, setSeason] = useState(String(item.season ?? 1));
  const [number, setNumber] = useState(String(item.episode ?? ''));
  const native = id === 'native';
  const video = native ? 'native' : episode ? [id, season, number].join(':') : id;
  const ready = native || !episode || [season, number].every((n) => /^\d{1,5}$/.test(n));
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => {
      el?.close();
    };
  }, []);
  function select(value: string) {
    localStorage.setItem(storage, value);
    identify(value);
    list([]);
    fail('');
  }
  async function search() {
    const query = name.trim();
    if (imdb.test(query)) {
      select(query);
      return;
    }
    wait(true);
    fail('');
    list([]);
    try {
      const matches = await api.searchCinemeta(title.kind, query);
      list(matches);
      if (!matches.length)
        fail('Sin coincidencias. Prueba el título original o introduce el ID de IMDb.');
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <dialog className="streams" ref={dialog} onCancel={close} aria-label="Fuentes de reproducción">
      <header className="stream-line">
        <div>
          <h2>{title.title}</h2>
          <p>{episode ? episodeLabel(item) : 'Fuentes de reproducción'}</p>
        </div>
        <button aria-label="Cerrar fuentes" onClick={close}>
          <X size={20} />
        </button>
      </header>
      {!id ? (
        <>
          <p>
            Busca el título en Cinemeta o escribe su identificador de IMDb. Se recordará tu elección
            en este dispositivo.
          </p>
          <form
            className="stream-line"
            onSubmit={(e) => {
              e.preventDefault();
              void search();
            }}
          >
            <input
              aria-label="Título o ID de IMDb"
              value={name}
              disabled={busy}
              onChange={(e) => {
                edit(e.target.value);
              }}
            />
            <button disabled={busy || !name.trim()}>
              {busy ? 'Buscando…' : imdb.test(name.trim()) ? 'Usar ID' : 'Buscar'}
            </button>
          </form>
          {stremio && (
            <button
              onClick={() => {
                localStorage.removeItem(storage);
                identify('native');
              }}
            >
              Usar ID del catálogo
            </button>
          )}
          {error && <p role="alert">{error}</p>}
          {results.map((r) => (
            <button
              className="stream-row"
              key={r.id}
              onClick={() => {
                select(r.id);
              }}
            >
              {r.name} · {r.year} · {r.id}
            </button>
          ))}
        </>
      ) : (
        <>
          <div className="stream-line">
            <p>{native ? 'ID del catálogo de Stremio' : 'IMDb · ' + id}</p>
            <button
              onClick={() => {
                identify('');
              }}
            >
              Cambiar título
            </button>
          </div>
          {episode && !native && (
            <div className="stream-line">
              <label>
                Temporada{' '}
                <input
                  type="number"
                  min="0"
                  value={season}
                  onChange={(e) => {
                    setSeason(e.target.value);
                  }}
                />
              </label>
              <label>
                Episodio{' '}
                <input
                  type="number"
                  min="0"
                  value={number}
                  onChange={(e) => {
                    setNumber(e.target.value);
                  }}
                />
              </label>
            </div>
          )}
          <p>
            Al elegir un torrent, otros participantes de la red P2P podrán ver tu IP. La descarga es
            temporal.
          </p>
          {ready ? (
            addons.map((a) => (
              <Provider
                key={String(a.id) + video}
                addon={a}
                item={item}
                video={video}
                play={play}
              />
            ))
          ) : (
            <p>Indica la temporada y el episodio.</p>
          )}
        </>
      )}
    </dialog>
  );
}
