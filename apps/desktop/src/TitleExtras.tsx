// SPDX-License-Identifier: GPL-3.0-or-later
// Sections below the main part of a title page.
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { api, episodeLabel, mediaKey, type Entry } from './api';
import { about, badges, people, technical, type Fact } from './facts';
import { Flags } from './Flags';
import { placeName } from './languages';
import { Rail } from './Rails';

interface Props {
  account: number;
  item: Entry;
  /** File described in the technical facts: the movie itself or the next episode. */
  sample: Entry | undefined;
  open: (item: Entry) => void;
  search: (query: string) => void;
}

function Facts({ name, facts }: { name: string; facts: Fact[] }) {
  if (!facts.length) return null;
  return (
    <section aria-label={name}>
      <h3>{name}</h3>
      <dl>
        {facts.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Gallery({ images }: { images: string[] }) {
  const [failed, skip] = useState<string[]>([]);
  const [selected, select] = useState<string | null>(null);
  const list = images.filter((src) => !failed.includes(src));
  useEffect(() => {
    if (!selected) return;
    const key = (e: KeyboardEvent) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (e.key !== 'Escape' && !step) return;
      // Escape also leaves the title page, so the open image goes first.
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!step) select(null);
      else select(list[(list.indexOf(selected) + step + list.length) % list.length] ?? null);
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
    };
  });
  if (!list.length) return null;
  return (
    <section className="gallery" aria-label="Imágenes">
      <h3>Imágenes</h3>
      <div>
        {list.map((src, i) => (
          <button
            key={src}
            aria-label={['Ampliar imagen', i + 1, 'de', list.length].join(' ')}
            onClick={() => {
              select(src);
            }}
          >
            <img
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              src={src}
              onError={() => {
                skip((old) => [...old, src]);
              }}
            />
          </button>
        ))}
      </div>
      {selected && (
        <button
          className="lightbox"
          aria-label="Cerrar imagen"
          autoFocus
          onClick={() => {
            select(null);
          }}
        >
          <img alt="" referrerPolicy="no-referrer" src={selected} />
        </button>
      )}
    </section>
  );
}

export function TitleExtras({ account, item, sample, open, search }: Props) {
  const [versions, setVersions] = useState<Entry[]>([]);
  const [similar, setSimilar] = useState<Entry[]>([]);
  const key = mediaKey(item);
  const { kind, id, enriched } = item;
  useEffect(() => {
    let alive = true;
    const target = { kind, id } as Entry;
    // Both lists come from the local catalog and are optional.
    void api
      .variants(account, target)
      .then((found) => {
        if (alive) setVersions(found.filter((e) => mediaKey(e) !== key));
      })
      .catch(() => undefined);
    void api
      .similar(account, target)
      .then((found) => {
        if (alive) setSimilar(found);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [account, kind, id, key, enriched]);
  const roles = people(item);
  const images = (item.metadata?.gallery ?? '').split(' ').filter(Boolean).slice(0, 12);
  return (
    <div className="title-extras">
      {!!versions.length && (
        <section aria-label="Otras versiones">
          <h3>Otras versiones</h3>
          <div className="versions">
            {versions.map((e) => (
              <button
                key={mediaKey(e)}
                title={e.label}
                onClick={() => {
                  open(e);
                }}
              >
                <Flags codes={e.audio} />
                <span>
                  {[
                    e.title !== item.title && e.title,
                    e.audio.map(placeName).join(', '),
                    e.year !== item.year && e.year,
                    ...badges(e),
                  ]
                    .filter(Boolean)
                    .join(' · ') || e.label}
                  <small>{e.category}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        </section>
      )}
      {!!roles.length && (
        <section className="people" aria-label="Reparto y equipo">
          <h3>Reparto y equipo</h3>
          <dl>
            {roles.map(([role, names]) => (
              <div key={role}>
                <dt>{role}</dt>
                <dd>
                  {names.map((name) => (
                    <button
                      key={name}
                      title={'Buscar más títulos con ' + name}
                      onClick={() => {
                        search(name);
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <Gallery images={images} />
      <div className="credits">
        <Facts name="Detalles" facts={about(item)} />
        <Facts
          name={
            sample?.kind === 'episode'
              ? 'Ficha técnica · ' + episodeLabel(sample, false)
              : 'Ficha técnica'
          }
          facts={sample ? technical(sample) : []}
        />
      </div>
      {!!similar.length && (
        <Rail
          account={account}
          row={{
            key: 'similar',
            kind: '',
            category: '',
            name: 'Títulos parecidos',
            items: similar,
            closed: true,
          }}
          all={() => undefined}
          open={open}
          resume={open}
        />
      )}
    </div>
  );
}
