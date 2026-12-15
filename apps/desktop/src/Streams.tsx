// SPDX-License-Identifier: GPL-3.0-or-later
// Every way to play a film or an episode, from accounts, playlists and add-ons alike.
import { profileKey, personalStorage } from './preferences';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshCw, X } from 'lucide-react';
import {
  api,
  episodeLabel,
  message,
  resumeAt,
  time,
  type Account,
  type Addon,
  type Candidate,
  type Choice,
  type Entry,
} from './api';
import { badges, weight } from './facts';
import { Flags } from './Flags';
import { decimal } from './labels';
import { cancelChecks, check, linkKey, useLink } from './links';

/** The entry to play, with the chosen version or stream. */
type Choose = (item: Entry) => void;

const reasons: Record<string, string> = {
  gone: 'Enlace caído',
  unauthorized: 'Acceso rechazado',
  not_video: 'No es un vídeo',
  stream_expired: 'Enlace caducado',
  played: 'Falló al reproducir',
};
/** A slower start is noticeable when opening and seeking. */
const SLOW = 2500;

function Condition({ option }: { option: Option }) {
  const link = useLink(linkKey(option.item));
  const { torrent, seeds } = option;
  let level = 'unknown';
  let text = 'Sin comprobar';
  let detail = '';
  if (link?.state === 'checking')
    return (
      <span className="link unknown">
        <i className="spin" aria-hidden />
        Comprobando…
      </span>
    );
  if (link?.state === 'bad') {
    level = 'bad';
    text = reasons[link.reason] ?? 'No responde';
  } else if (torrent) {
    if (seeds !== null) level = seeds >= 10 ? 'good' : seeds ? 'fair' : 'bad';
    text =
      seeds === null
        ? 'Semillas sin datos'
        : seeds
          ? String(seeds) + (seeds === 1 ? ' semilla' : ' semillas')
          : 'Sin semillas';
  } else if (link) {
    const slow = link.delay > SLOW;
    level = slow ? 'fair' : 'good';
    text = slow ? 'Lento' : 'Disponible';
    detail = [link.size && weight(link.size), slow && decimal(link.delay / 1000) + ' s']
      .filter(Boolean)
      .join(' · ');
  }
  return (
    <span className={'link ' + level}>
      <i aria-hidden />
      {text}
      {detail && <small>{detail}</small>}
    </span>
  );
}

interface Option {
  /** The entry with this source chosen. */
  item: Entry;
  label: string;
  tag?: string;
  facts?: ReactNode;
  torrent: boolean;
  seeds: number | null;
  onDemand: boolean;
}

/** Few at a time. Each one shown costs a request. */
const STEP = 6;
function Links({ name, options, play }: { name: string; options: Option[]; play: Choose }) {
  const [shown, show] = useState(STEP);
  const visible = options.slice(0, shown);
  function run(list: Option[], again: boolean) {
    for (const { item } of list) {
      // One connection per account. Add-on links usually live on different servers.
      const account = item.variant?.split(':')[0];
      check(account ?? 'addons', account ? 1 : 4, linkKey(item), () => api.checkLink(item), again);
    }
  }
  useEffect(() => {
    run(
      options.slice(0, shown).filter((o) => !o.torrent && !o.onDemand),
      false,
    );
  }, [options, shown]);
  const direct = visible.filter((o) => !o.torrent);
  const left = options.length - shown;
  return (
    <>
      <div className="stream-line">
        <h3>{name}</h3>
        {direct.length > 0 && (
          <button
            className="plain"
            onClick={() => {
              run(direct, true);
            }}
          >
            <RefreshCw size={14} />
            Comprobar enlaces
          </button>
        )}
      </div>
      {direct.some((o) => o.onDemand) && (
        <p>
          Este addon prepara los enlaces al abrirlos. Comprobarlos puede añadirlos a tu cuenta de
          Debrid, así que solo se hace si lo pides.
        </p>
      )}
      {visible.some((o) => o.torrent) && (
        <p>
          Las semillas son las que indica el addon. Al elegir un torrent, otros participantes de la
          red P2P podrán ver tu IP. La descarga es temporal.
        </p>
      )}
      {visible.map((option) => (
        <button
          className="stream-row"
          key={linkKey(option.item)}
          onClick={() => {
            play(option.item);
          }}
        >
          {option.tag && <strong>{option.tag}</strong>}
          <span>
            {option.label}
            {option.facts}
          </span>
          <Condition option={option} />
        </button>
      ))}
      {left > 0 && (
        <button
          className="plain"
          onClick={() => {
            show(shown + STEP * 2);
          }}
        >
          Mostrar más ({left})
        </button>
      )}
    </>
  );
}

function Versions({ account, item, play }: { account: number; item: Entry; play: Choose }) {
  const [options, list] = useState<Option[] | null>(null);
  const [error, fail] = useState('');
  useEffect(() => {
    let current = true;
    void api
      .variants(account, item)
      .then((found) => {
        if (!current) return;
        list(
          found.map((v) => ({
            item: { ...item, variant: v.id },
            label: v.label,
            facts: (
              <small>
                {badges(v).join(' · ')}
                <Flags codes={v.audio} limit={5} />
              </small>
            ),
            torrent: false,
            seeds: null,
            onDemand: false,
          })),
        );
      })
      .catch((e: unknown) => {
        if (current) fail(message(e));
      });
    return () => {
      current = false;
    };
  }, [account, item]);
  if (error) return <p role="alert">{error}</p>;
  if (!options?.length) return null;
  return (
    <section aria-label="Tus cuentas y listas">
      <Links name="Tus cuentas y listas" options={options} play={play} />
    </section>
  );
}

function Provider({
  addon,
  item,
  video,
  play,
}: {
  addon: Addon;
  item: Entry;
  video: string;
  play: Choose;
}) {
  const [options, list] = useState<Option[]>([]);
  const [error, fail] = useState('');
  const [busy, wait] = useState(true);
  const [retry, again] = useState(0);
  useEffect(() => {
    let current = true;
    const option = (row: Choice, i: number): Option => ({
      item: { ...item, stream: row.key, torrent: row.torrent },
      label: row.label || 'Fuente ' + String(i + 1),
      tag: row.torrent ? 'Torrent' : 'Directo',
      torrent: row.torrent,
      seeds: row.seeds,
      onDemand: row.onDemand,
    });
    void api
      .addonChoices(addon.id, item, video)
      .then((rows) => {
        if (current) list(rows.map(option));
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
    <section aria-label={addon.name}>
      {options.length ? (
        <Links name={addon.name} options={options} play={play} />
      ) : (
        <>
          <h3>{addon.name}</h3>
          {busy ? (
            <p role="status">Buscando fuentes…</p>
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
        </>
      )}
    </section>
  );
}

const imdb = /^tt\d{1,12}$/;

/** Add-ons know titles by their IMDb ID, which accounts and playlists often lack. */
function Addons({
  account,
  item,
  addons,
  play,
}: {
  account: Account;
  item: Entry;
  addons: Addon[];
  play: Choose;
}) {
  const episode = item.kind === 'episode';
  const kind = episode ? 'series' : 'movie';
  const media = episode ? item.seriesId : item.id;
  const storage = ['imdb', kind, media].join(':');
  const [title, know] = useState<{ imdb: string | null; stremio: boolean } | null>(null);
  const [saved, save] = useState(() => personalStorage().getItem(profileKey(storage)) ?? '');
  const [matching, match] = useState(false);
  const [name, edit] = useState((episode ? item.series : null) ?? item.title);
  const [results, list] = useState<Candidate[]>([]);
  const [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const [season, setSeason] = useState(String(item.season ?? 1));
  const [number, setNumber] = useState(String(item.episode ?? ''));
  const remote = account.kind === 'xtream' || account.kind === 'stremio';
  useEffect(() => {
    let current = true;
    const load = async () => {
      const read = async (refresh: boolean) => {
        const found = media ? await api.title(account.id, kind, media, refresh) : null;
        const id = found?.item.metadata?.imdb ?? '';
        if (current) know({ imdb: imdb.test(id) ? id : null, stremio: !!found?.stremio });
        return !!id || !!found?.item.enriched;
      };
      const complete = await read(false).catch(() => {
        if (current) know({ imdb: null, stremio: false });
        return false;
      });
      if (!complete && remote && current) await read(true).catch(() => undefined);
    };
    void load();
    return () => {
      current = false;
    };
  }, [account.id, kind, media, remote]);

  const valid = imdb.test(saved) || (saved === 'native' && title?.stremio) ? saved : null;
  const id = valid ?? title?.imdb ?? (title?.stremio ? 'native' : '');
  const native = id === 'native';
  const ready = native || !episode || [season, number].every((n) => /^\d{1,5}$/.test(n));
  const video = episode && !native ? [id, season, number].join(':') : id;

  function select(value: string) {
    personalStorage().setItem(profileKey(storage), value);
    save(value);
    match(false);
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
      const matches = await api.searchCinemeta(kind, query);
      list(matches);
      if (!matches.length)
        fail('Sin coincidencias. Prueba el título original o introduce el ID de IMDb.');
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  if (!title && !valid)
    return (
      <section>
        <p role="status">Buscando fuentes…</p>
      </section>
    );
  if (!id || matching)
    return (
      <section aria-label="Addons">
        <h3>Addons</h3>
        <p>
          Para buscar en tus addons, confirma de qué título se trata. Búscalo en Cinemeta o escribe
          su identificador de IMDb. Se recordará en este dispositivo.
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
          {id && (
            <button
              type="button"
              onClick={() => {
                match(false);
              }}
            >
              Cancelar
            </button>
          )}
        </form>
        {title?.stremio && (
          <button
            onClick={() => {
              select('native');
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
      </section>
    );
  return (
    <>
      {ready ? (
        addons.map((a) => (
          <Provider key={String(a.id) + video} addon={a} item={item} video={video} play={play} />
        ))
      ) : (
        <p>Indica la temporada y el episodio.</p>
      )}
      <details className="match" open={!ready || undefined}>
        <summary>¿No es este título?</summary>
        <div className="stream-line">
          <p>
            Los addons buscan{' '}
            {native ? 'el ID de su catálogo' : 'IMDb ' + video.replace(/:/g, ' · ')}
          </p>
          <button
            onClick={() => {
              match(true);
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
      </details>
    </>
  );
}

export function SourcePicker({
  account,
  item,
  start,
  play,
  close,
}: {
  account: Account;
  item: Entry;
  /** Where playback will begin, in seconds. */
  start: number;
  play: Choose;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const addons = account.streamAddons ?? [];
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => {
      cancelChecks();
      el?.close();
    };
  }, []);
  const details = [
    item.kind === 'episode' ? episodeLabel(item) : '',
    start > 0 && resumeAt(item) ? 'Continúa en ' + time(start) : '',
  ].filter(Boolean);
  return (
    <dialog className="streams" ref={dialog} onCancel={close} aria-label="Elegir fuente">
      <header className="stream-line">
        <div>
          <small>Elige una fuente</small>
          <h2>{(item.kind === 'episode' ? item.series : null) ?? item.title}</h2>
          {details.length > 0 && <p>{details.join(' · ')}</p>}
        </div>
        <button aria-label="Cerrar fuentes" onClick={close}>
          <X size={20} />
        </button>
      </header>
      <Versions account={account.id} item={item} play={play} />
      {addons.length > 0 && <Addons account={account} item={item} addons={addons} play={play} />}
    </dialog>
  );
}
