// SPDX-License-Identifier: GPL-3.0-or-later
import { Check, Play } from 'lucide-react';
import { useState } from 'react';
import { concealed, visibleName, finished, resumeAt, type Entry, type Metadata } from './api';
import { badges, date, runtime } from './facts';
import { Flags } from './Flags';
import { decimal, remaining } from './labels';
import { codes } from './languages';
import { Reaction } from './Presence';

interface Props {
  episodes: Entry[];
  season: number | undefined;
  /** Metadata of the series, with what is known about each season. */
  metadata: Metadata;
  busy: boolean;
  select: (season: number) => void;
  play: (episode: Entry) => void;
  /** Change the watched state of an episode, or of the season on screen. */
  mark: (value: boolean, episode?: Entry) => void;
}
const seasonName = (n: number) => (n === 0 ? 'Especiales' : 'Temporada ' + String(n));

export function Episodes({ episodes, season, metadata, busy, select, play, mark }: Props) {
  const [shown, reveal] = useState<string[]>([]);
  const seasons = Array.from(new Set(episodes.map((e) => e.season ?? 1)));
  const list = episodes.filter((e) => (e.season ?? 1) === season);
  const about = (key: string) => metadata[['season', season ?? 0, key].join('.')];
  const seen = list.filter(finished).length;
  const complete = list.length > 0 && seen === list.length;
  const name = about('name');
  const details = [
    name && name !== seasonName(season ?? 0) ? name : '',
    date(about('released')),
    list.length === 1 ? '1 episodio' : String(list.length) + ' episodios',
    seen && !complete ? String(seen) + (seen === 1 ? ' visto' : ' vistos') : '',
  ].filter(Boolean);
  return (
    <section className="episode-index">
      <div className="heading">
        <h3>Episodios</h3>
        <div className="actions">
          {list.length > 0 && (
            <button
              className="mark"
              aria-pressed={complete}
              onClick={() => {
                mark(!complete);
              }}
            >
              <Reaction on={complete}>
                <Check size={16} />
              </Reaction>
              {complete ? 'Temporada vista' : 'Marcar temporada como vista'}
            </button>
          )}
          {seasons.length > 0 && (
            <select
              aria-label="Temporada"
              value={season}
              onChange={(e) => {
                select(Number(e.target.value));
              }}
            >
              {seasons.map((s) => (
                <option key={s} value={s}>
                  {seasonName(s)}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      {!!list.length && (
        <div className="season">
          <small>{details.join(' · ')}</small>
          {!list.some(concealed) && about('plot') && <p>{about('plot')}</p>}
        </div>
      )}
      {!episodes.length && <p>{busy ? 'Cargando episodios…' : 'No hay episodios disponibles.'}</p>}
      {list.map((e) => {
        const hidden = concealed(e) && !shown.includes(e.id);
        const done = finished(e);
        const facts = [runtime(e), date(e.metadata?.released), ...badges(e)].filter(Boolean);
        if (e.rating) facts.unshift('★ ' + decimal(e.rating));
        return (
          <div className={'episode-row' + (done ? ' done' : '')} key={e.id}>
            <button
              className="open"
              onClick={() => {
                play(e);
              }}
            >
              <b>{e.episode ?? '·'}</b>
              <div className="still">
                {!hidden && e.logo && (
                  <img
                    key={e.logo}
                    loading="lazy"
                    src={e.logo}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                )}
                <Play size={20} fill="currentColor" />
                {resumeAt(e) > 0 && (
                  <div className="track">
                    <div style={{ width: String((100 * e.position) / e.duration) + '%' }} />
                  </div>
                )}
              </div>
              <div>
                <strong>{hidden ? visibleName(e) : e.title}</strong>
                <small>
                  {facts.join(' · ')}
                  <Flags codes={codes(e.metadata?.audios)} limit={5} />
                </small>
                {!hidden && e.description && <span>{e.description}</span>}
                {resumeAt(e) > 0 && <small className="left">{remaining(e)}</small>}
              </div>
            </button>
            {concealed(e) && (
              <button
                onClick={() => {
                  reveal(hidden ? [...shown, e.id] : shown.filter((id) => id !== e.id));
                }}
              >
                {hidden ? 'Mostrar detalles' : 'Ocultar detalles'}
              </button>
            )}
            <button
              className="mark"
              aria-pressed={done}
              aria-label={
                (done ? 'Marcar como no visto: ' : 'Marcar como visto: ') + visibleName(e)
              }
              title={done ? 'Visto. Pulsa para quitar la marca' : 'Marcar como visto'}
              onClick={() => {
                mark(!done, e);
              }}
            >
              <Reaction on={done}>
                <Check size={17} />
              </Reaction>
            </button>
          </div>
        );
      })}
    </section>
  );
}
