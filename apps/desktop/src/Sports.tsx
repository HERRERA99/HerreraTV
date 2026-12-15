// SPDX-License-Identifier: GPL-3.0-or-later
import { Play, RefreshCw, Eye } from 'lucide-react';
import './sports.css';
import { useEffect, useState } from 'react';
import { api, message, type Entry, type Broadcast } from './api';
import { useNow } from './guide';
import { usePreferences } from './preferences';

const sports: [string, RegExp][] = [
  [
    'Fútbol',
    /\b(f[uú]tbol|soccer|football|laliga|la liga|premier league|champions league|europa league|copa del rey|serie a|bundesliga|liga de campeones|mundial de clubes|copa libertadores|liga f|ligue 1|liga hypermotion)\b/i,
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
      from + 36 * 3600,
    );
    for (const row of rows) {
      const channel = page.items.find((e) => e.id === row.id);
      if (!channel) continue;
      for (const b of row.items) {
        const context = channel.category + ' ' + channel.title;
        const sport =
          sports.find(([, pattern]) => pattern.test(b.title))?.[0] ??
          sports.find(([, pattern]) => pattern.test(b.description ?? ''))?.[0] ??
          (/\s(?:vs\.?|v\.|[-–])\s|\b(directo|jornada|final|partido|carrera|clasificación)\b/i.test(
            b.title,
          )
            ? sports.find(([, pattern]) => pattern.test(context))?.[0]
            : undefined);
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
  const [day, setDay] = useState('');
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
  const available = rows?.filter((e) => e.stop > now) ?? [];
  const days = Array.from(new Set(available.map((e) => dateKey(Math.max(e.start, now)))));
  const activeDay = days.includes(day) ? day : '';
  const visible = available.filter(
    (e) =>
      (!activeDay || dateKey(Math.max(e.start, now)) === activeDay) &&
      (!sport || e.sport === sport) &&
      [e.title, e.description, ...e.channels.map((c) => c.title)]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const live = visible.filter((e) => e.start <= now);
  const upcoming = visible.filter((e) => e.start > now);
  return (
    <section className="sports page">
      <header className="heading">
        <h2>Deportes</h2>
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
          aria-label="Actualizar"
          title="Actualizar"
          onClick={() => {
            retry(attempt + 1);
          }}
        >
          <RefreshCw size={18} />
          <span>Actualizar</span>
        </button>
      </header>
      <div className="sport-filters" role="group" aria-label="Deporte">
        <button
          aria-pressed={!sport}
          onClick={() => {
            filter('');
          }}
        >
          Todos
        </button>
        {sports
          .filter(([name]) => name === sport || available.some((e) => e.sport === name))
          .map(([name]) => (
            <button
              key={name}
              aria-pressed={name === sport}
              onClick={() => {
                filter(name);
              }}
            >
              {name}
            </button>
          ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <p role="status">Consultando la guía…</p>}
      {rows && !available.length && (
        <p>
          No hay eventos identificados en la programación. En Ajustes puedes actualizar la guía de
          tus fuentes.
        </p>
      )}
      {available.length > 0 && (
        <>
          <div className="sport-filters days" role="group" aria-label="Día">
            <button
              aria-pressed={!activeDay}
              onClick={() => {
                setDay('');
              }}
            >
              Toda la agenda
            </button>
            {days.map((date) => (
              <button
                aria-pressed={activeDay === date}
                key={date}
                onClick={() => {
                  setDay(date);
                }}
              >
                {date === dateKey(now) ? 'Hoy' : date}
              </button>
            ))}
          </div>
          {!visible.length && <p>Sin eventos para esta selección.</p>}
          {[live, upcoming].map((group, index) =>
            group.length ? (
              <section key={index} className="event-group">
                <h3>
                  {index ? 'Próximos eventos' : 'En directo'} <small>{group.length}</small>
                </h3>
                <div className="events">
                  {group.map((event, i) => (
                    <EventCard
                      key={String(event.start) + event.title}
                      event={event}
                      now={now}
                      play={play}
                      featured={i === 0 && (index === 0 || !live.length)}
                      spoilers={spoilers}
                    />
                  ))}
                </div>
              </section>
            ) : null,
          )}
        </>
      )}
    </section>
  );
}
const dateKey = (seconds: number) =>
  new Date(seconds * 1000).toLocaleDateString('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
const clock = (seconds: number) =>
  new Date(seconds * 1000).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
function EventCard({
  event,
  now,
  play,
  featured,
  spoilers,
}: {
  event: Event;
  now: number;
  play: (channel: Entry, channels: Entry[]) => void;
  featured: boolean;
  spoilers: boolean;
}) {
  const [revealed, reveal] = useState(false);
  const hidden = spoilers && !revealed;
  const { start, stop, channels } = event;
  const live = start <= now;
  const minutes = Math.ceil(((live ? stop : start) - now) / 60);
  const logo = channels.find((c) => c.logo)?.logo;
  return (
    <article className={featured ? 'featured' : ''}>
      <header>
        <div>
          <span className={live ? 'live-badge' : ''}>
            {live ? 'EN DIRECTO' : dateKey(start) === dateKey(now) ? 'Hoy' : dateKey(start)}
          </span>{' '}
          · {event.sport}
        </div>
        {logo && (
          <img
            src={logo}
            alt=""
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.hidden = true;
            }}
          />
        )}
      </header>
      <h4>{hidden ? 'Evento deportivo' : event.title}</h4>
      <div className="event-time">
        {clock(start)} – {clock(stop)}
        {live
          ? ' · Quedan ' + String(minutes) + ' min'
          : minutes <= 60
            ? ' · Empieza en ' + String(minutes) + ' min'
            : ''}
      </div>
      {live && <progress value={now - start} max={stop - start} aria-label="Tiempo transcurrido" />}
      {spoilers && (
        <button
          className="plain"
          onClick={() => {
            reveal(!revealed);
          }}
        >
          <Eye size={16} />
          {hidden ? 'Mostrar evento' : 'Ocultar evento'}
        </button>
      )}
      {featured && !hidden && event.description && <p>{event.description}</p>}
      <footer>
        {channels.map((channel, i) => (
          <button
            key={channel.id}
            className={live && i === 0 ? 'primary' : ''}
            onClick={() => {
              play(channel, channels);
            }}
          >
            <Play size={15} fill="currentColor" />
            {live ? 'Ver ' + channel.title : 'Ir a ' + channel.title}
          </button>
        ))}
      </footer>
    </article>
  );
}
