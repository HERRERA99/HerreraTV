// SPDX-License-Identifier: GPL-3.0-or-later
// Player panels that only make sense for channels: their sources and their programmes.
import { X } from 'lucide-react';
import type { Broadcast, Entry } from './api';
import { Option, Tool } from './controls';
import { Flag } from './Flags';
import { elapsed } from './guide';
import { clock, quality } from './labels';
import { prefer, usePreferences } from './preferences';

export function Airing({ live, now }: { live: Broadcast; now: number }) {
  return (
    <div className="programme">
      <time>{clock(live.start)}</time>
      <div
        className="track"
        role="progressbar"
        aria-label={live.title}
        aria-valuenow={Math.round(elapsed(live, now))}
      >
        <b style={{ width: String(elapsed(live, now)) + '%' }} />
      </div>
      <time>{clock(live.stop)}</time>
    </div>
  );
}

export function Schedule({
  list,
  now,
  close,
}: {
  list: Broadcast[];
  now: number;
  close: () => void;
}) {
  const today = new Date(now * 1000).toDateString();
  const day = (p: Broadcast) => {
    const date = new Date(p.start * 1000);
    return date.toDateString() === today
      ? ''
      : date.toLocaleDateString('es-ES', { weekday: 'short' }) + ' ';
  };
  return (
    <section className="panel drawer" aria-label="Programación">
      <div className="heading">
        <h3>Programación</h3>
        <Tool title="Cerrar" className="below end" onClick={close}>
          <X size={20} />
        </Tool>
      </div>
      <ol className="list schedule">
        {list.map((p) => (
          <li key={p.start} aria-current={p.start <= now && p.stop > now ? 'true' : undefined}>
            <time>
              {day(p)}
              {clock(p.start)}
            </time>
            <div>
              <strong>{p.title}</strong>
              {p.start <= now && p.stop > now && <Airing live={p} now={now} />}
              {p.description && <small>{p.description}</small>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function SourceList({
  sources,
  selected,
  choose,
  auto,
}: {
  sources: Entry[];
  selected: number;
  choose: (index: number) => void;
  /** Tells the player about the new preference. */
  auto: (value: boolean) => void;
}) {
  const choice = usePreferences();
  return (
    <section className="panel popover" aria-label="Fuentes del canal">
      <div className="sources">
        <h3>Fuentes</h3>
        {sources.map((s, i) => (
          <Option
            key={s.id}
            selected={i === selected}
            onClick={() => {
              choose(i);
            }}
          >
            {s.locale && <Flag code={s.locale} />}
            <span>
              {s.label}
              <small>{[quality(s.height), s.category].filter(Boolean).join(' · ')}</small>
            </span>
          </Option>
        ))}
        <label className="preference">
          <span>
            Cambio automático
            <small>Si se corta o va a pararse</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={choice.auto}
            onChange={(e) => {
              prefer({ auto: e.target.checked });
              auto(e.target.checked);
            }}
          />
        </label>
      </div>
    </section>
  );
}
