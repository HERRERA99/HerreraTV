// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from 'react';
import { api, message, type Entry, type Broadcast } from './api';
import { useNow } from './guide';
import { usePreferences } from './preferences';

const sports: [string, RegExp][] = [
  [
    'Fútbol',
    /\b(f[uú]tbol|soccer|football|laliga|la liga|premier league|champions league|europa league|copa del rey|serie a|bundesliga)\b/i,
  ],
  ['Baloncesto', /\b(baloncesto|basketball|nba|acb|euroliga)\b/i],
  ['Motor', /\b(motogp|f[oó]rmula 1|f1|rally|superbike|nascar)\b/i],
  ['Tenis', /\b(tenis|tennis|atp|wta|wimbledon|roland garros)\b/i],
  ['Ciclismo', /\b(ciclismo|cycling|tour de france|vuelta a españa|giro de italia)\b/i],
  [
    'Otros',
    /\b(deportes?|sports?|rugby|golf|boxeo|ufc|mma|voleibol|balonmano|hockey|nataci[oó]n|atletismo|p[aá]del|nfl)\b/i,
  ],
];
interface Event extends Broadcast {
  sport: string;
  channels: Entry[];
}
async function load(id: number, signal: AbortSignal) {
  const events = new Map<string, Event>();
  const from = Math.floor(Date.now() / 1000);
  for (let offset = 0; !signal.aborted; offset += 120) {
    const page = await api.browse(id, {
      kind: 'live',
      category: '',
      query: '',
      offset,
      limit: 120,
    });
    if (!page.items.length) break;
    const rows = await api.timetable(
      id,
      page.items.map((e) => e.id),
      from,
      from + 86400,
    );
    for (const row of rows) {
      const channel = page.items.find((e) => e.id === row.id);
      if (!channel) continue;
      for (const b of row.items) {
        const sport =
          sports.find(([, pattern]) => pattern.test(b.title + ' ' + (b.description ?? '')))?.[0] ??
          sports.find(([, pattern]) => pattern.test(channel.category + ' ' + channel.title))?.[0];
        if (!sport || b.stop <= from) continue;
        const key = String(b.start) + '/' + b.title.trim().toLowerCase();
        const found: Event = events.get(key) ?? { ...b, sport, channels: [] };
        if (!found.channels.some((c) => c.id === channel.id)) found.channels.push(channel);
        events.set(key, found);
      }
    }
    if (offset + 120 >= page.total) break;
  }
  return Array.from(events.values()).sort((a, b) => a.start - b.start);
}
export function Sports({
  id,
  revision,
  play,
}: {
  id: number;
  revision: number;
  play: (channel: Entry, channels: Entry[]) => void;
}) {
  const now = useNow(),
    period = Math.floor(now / 300);
  const { spoilers } = usePreferences();
  const [rows, setRows] = useState<Event[] | null>(null);
  const [error, fail] = useState('');
  const [query, search] = useState('');
  const [sport, filter] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void load(id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setRows(data);
          fail('');
        }
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) fail(message(e));
      });
    return () => {
      controller.abort();
    };
  }, [id, revision, period, attempt]);
  const visible = rows?.filter(
    (e) =>
      e.stop > now &&
      (!sport || e.sport === sport) &&
      (e.title + ' ' + (e.description ?? '') + ' ' + e.channels.map((c) => c.title).join(' '))
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="page sports">
      <h2>Deportes</h2>
      <div className="actions">
        <select
          aria-label="Deporte"
          value={sport}
          onChange={(e) => {
            filter(e.target.value);
          }}
        >
          <option value="">Todos los deportes</option>
          {sports.map(([name]) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Buscar competición"
          placeholder="Equipo, competición o canal"
          value={query}
          onChange={(e) => {
            search(e.target.value);
          }}
        />
        <button
          onClick={() => {
            retry(attempt + 1);
          }}
        >
          Actualizar
        </button>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !visible ? (
        <p role="status">Consultando la guía…</p>
      ) : !visible.length ? (
        <p>
          Sin eventos para este filtro en las próximas 24 horas. Comprueba la guía de las fuentes
          activas.
        </p>
      ) : null}
      {[true, false].map((live) => {
        const group = visible?.filter((e) => e.start <= now === live);
        return group?.length ? (
          <section key={String(live)}>
            <h3>{live ? 'En directo' : 'Próximas 24 horas'}</h3>
            {group.map((e) => (
              <article className="account" key={String(e.start) + e.title}>
                <small>
                  {new Date(e.start * 1000).toLocaleString('es-ES', {
                    weekday: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  · {e.sport}
                </small>
                {spoilers ? (
                  <details>
                    <summary>Mostrar evento y resultado</summary>
                    <strong>{e.title}</strong>
                    <p>{e.description}</p>
                  </details>
                ) : (
                  <strong>{e.title}</strong>
                )}
                <div className="actions">
                  {e.channels.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        play(c, e.channels);
                      }}
                    >
                      Ver {c.title}
                    </button>
                  ))}
                </div>
              </article>
            ))}
          </section>
        ) : null;
      })}
    </section>
  );
}
