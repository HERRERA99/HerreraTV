// SPDX-License-Identifier: GPL-3.0-or-later
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { api, message, type Entry } from './api';
import { usePreferences } from './preferences';

interface Film {
  id: string;
  title: string;
  year: number | null;
  part: number | null;
  saga: string;
  available: boolean;
}
export function Collections({ open, revision }: { open: (e: Entry) => void; revision: number }) {
  const { safe } = usePreferences();
  const [films, set] = useState<Film[] | null>(null);
  const [query, search] = useState('');
  const [error, fail] = useState('');
  const [selected, choose] = useState('');
  useEffect(() => {
    let alive = true;
    void invoke<Film[]>('collections', { safe })
      .then((data) => {
        if (alive) set(data);
      })
      .catch((e: unknown) => {
        if (alive) fail(message(e));
      });
    return () => {
      alive = false;
    };
  }, [revision, safe]);
  const groups = new Map<string, Film[]>();
  for (const film of films ?? []) {
    const name = film.saga.toLowerCase();
    const group = groups.get(name) ?? [];
    group.push(film);
    groups.set(name, group);
  }
  const current = groups.get(selected);
  return (
    <section className="page lists">
      <h2>Sagas y colecciones</h2>
      {error && <p role="alert">{error}</p>}
      {current ? (
        <>
          <button
            onClick={() => {
              choose('');
            }}
          >
            ← Todas las sagas
          </button>
          <h3>{current[0]?.saga}</h3>
          {current.map((film) => (
            <div className="list-row" key={film.id}>
              <button
                disabled={!film.available}
                onClick={() =>
                  void api
                    .title(0, 'movie', film.id)
                    .then((result) => {
                      open(result.item);
                    })
                    .catch((e: unknown) => {
                      fail(message(e));
                    })
                }
              >
                {film.part && <small>Parte {film.part} · </small>}
                {film.title} {film.year && <small>({film.year})</small>}
                {film.available ? '' : ' · No disponible'}
              </button>
            </div>
          ))}
        </>
      ) : (
        <>
          <input
            aria-label="Buscar saga"
            type="search"
            placeholder="Buscar saga o película"
            value={query}
            onChange={(e) => {
              search(e.target.value);
            }}
          />
          {films && !films.length && (
            <p>
              Las fuentes todavía no han indicado colecciones. Actualiza el catálogo o abre las
              fichas para obtener sus datos.
            </p>
          )}
          {Array.from(groups)
            .filter(
              ([name, group]) =>
                name.includes(query.toLowerCase()) ||
                group.some((f) => f.title.toLowerCase().includes(query.toLowerCase())),
            )
            .map(([name, group]) => (
              <div className="list-row" key={name}>
                <button
                  onClick={() => {
                    choose(name);
                  }}
                >
                  {group[0]?.saga} · {group.filter((f) => f.available).length} de {group.length}{' '}
                  disponibles
                </button>
              </div>
            ))}
        </>
      )}
    </section>
  );
}
