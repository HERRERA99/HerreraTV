// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { Signal, SignalLow, SignalMedium, SignalZero, X } from 'lucide-react';
import { time } from './api';
import { codec, range, speakers } from './facts';
import { decimal, megabits, quality } from './labels';
import type { Health, Stats, Status } from './stream';
import { Tool } from './controls';
import './stats.css';

const icons = { good: Signal, fair: SignalMedium, poor: SignalLow, unknown: SignalZero };
export function HealthIcon({ health }: { health: Health }) {
  const Icon = icons[health];
  return <Icon className={'health ' + health} aria-hidden />;
}

/** Readings taken about once per second, newest last. */
export type Reading = Pick<Stats, 'speed' | 'buffer'>;
const width = 240;
const height = 44;
const span = 60;

function Spark({
  name,
  values,
  format,
  needed,
}: {
  name: string;
  values: number[];
  format: (n: number) => string;
  /** Level the stream needs, drawn as a reference. */
  needed?: number;
}) {
  const [at, point] = useState<number | null>(null);
  const top = Math.max(...values, needed ?? 0, 1e-9) * 1.15;
  const x = (i: number) => width - ((values.length - 1 - i) * width) / (span - 1);
  const y = (n: number) => height - 1 - (n / top) * (height - 3);
  const line = values.map((n, i) => `${x(i).toFixed(1)},${y(n).toFixed(1)}`).join(' ');
  const shown = at === null ? undefined : values[at];
  return (
    <figure>
      <figcaption>
        {name}
        <b>{format(shown ?? values.at(-1) ?? 0)}</b>
        <small>
          {at !== null && shown !== undefined
            ? 'hace ' + String(values.length - 1 - at) + ' s'
            : needed
              ? 'necesita ' + format(needed)
              : ''}
        </small>
      </figcaption>
      <svg
        viewBox={[0, 0, width, height].join(' ')}
        preserveAspectRatio="none"
        role="img"
        aria-label={name + ' en el último minuto. Ahora ' + format(values.at(-1) ?? 0)}
        onMouseMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const i = Math.round(
            values.length - 1 - ((box.right - e.clientX) / box.width) * (span - 1),
          );
          point(i >= 0 && i < values.length ? i : null);
        }}
        onMouseLeave={() => {
          point(null);
        }}
      >
        {values.length > 1 && (
          <>
            <polygon
              points={`${x(0).toFixed(1)},${String(height)} ${line} ${String(width)},${String(height)}`}
            />
            <polyline points={line} />
          </>
        )}
        {!!needed && <line className="needed" x1={0} x2={width} y1={y(needed)} y2={y(needed)} />}
        {at !== null && <line className="cursor" x1={x(at)} x2={x(at)} y1={0} y2={height} />}
      </svg>
    </figure>
  );
}

interface Props {
  status: Status;
  readings: Reading[];
  health: Health;
  text: string;
  live: boolean;
  /** Name of the current source of a channel. */
  source: string | undefined;
  close: () => void;
}

const bytes = (n: number) =>
  n >= 1e9 ? decimal(n / 1e9, 2) + ' GB' : decimal(n / 1e6, n < 1e7 ? 1 : 0) + ' MB';

/** Live state of the stream, in the corner of the picture. */
export function StreamStats({ status, readings, health, text, live, source, close }: Props) {
  const s = status.stats;
  const needed = (s.videoBitrate + s.audioBitrate) / 8;
  const rows: [string, string | false][] = [
    [
      'Imagen',
      status.height > 0 &&
        [
          String(status.width) + ' × ' + String(status.height),
          quality(status.height),
          range(s.transfer),
        ]
          .filter(Boolean)
          .join(' · '),
    ],
    [
      'Fluidez',
      s.frames > 0 &&
        [
          decimal(s.shown || s.frames, 1) + ' de ' + decimal(s.frames, 2) + ' fps',
          s.dropped.toLocaleString('es-ES') + (s.dropped === 1 ? ' perdida' : ' perdidas'),
        ].join(' · '),
    ],
    [
      'Vídeo',
      !!s.video &&
        [codec(s.video), s.videoBitrate > 0 && megabits(s.videoBitrate)]
          .filter(Boolean)
          .join(' · '),
    ],
    [
      'Audio',
      !!s.audio &&
        [
          codec(s.audio),
          speakers(s.channels),
          s.audioBitrate > 0 && decimal(s.audioBitrate / 1000, 0) + ' kb/s',
        ]
          .filter(Boolean)
          .join(' · '),
    ],
    ['Descodificación', !!s.video && (s.decoder ? 'Tarjeta gráfica' : 'Procesador')],
    ['Sincronía', !!s.audio && !!s.video && decimal(Math.abs(s.sync) * 1000, 0) + ' ms'],
    ['Cortes', s.uptime > 0 && String(s.pauses)],
    [
      'Recibido',
      s.uptime > 0 && (s.received > 0 ? bytes(s.received) + ' · ' : '') + time(s.uptime),
    ],
    [
      'Fuente',
      live &&
        status.sources > 1 &&
        String(status.source + 1) +
          ' de ' +
          String(status.sources) +
          (source ? ' · ' + source : ''),
    ],
    ['Cambios de fuente', status.switches > 0 && String(status.switches)],
  ];
  return (
    <section className="stats" aria-label="Estado de la emisión">
      <header>
        <HealthIcon health={health} />
        <strong>{text}</strong>
        <Tool title="Cerrar (I)" className="below end" onClick={close}>
          <X size={18} />
        </Tool>
      </header>
      <div className="charts">
        <Spark
          name="Descarga"
          values={readings.map((r) => r.speed)}
          format={(n) => megabits(n * 8)}
          {...(needed > 0 ? { needed } : {})}
        />
        <Spark
          name="Reserva"
          values={readings.map((r) => r.buffer)}
          format={(n) => decimal(n) + ' s'}
        />
      </div>
      <dl>
        {rows.map(
          ([name, value]) =>
            value && (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
    </section>
  );
}
