// SPDX-License-Identifier: GPL-3.0-or-later
// Filters and order of the movie and series catalogs.
import { useEffect, useState } from 'react';
import { ArrowDownUp, X } from 'lucide-react';
import { api, type CatalogKind, type Facets, type Filters, type Sort } from './api';
import { genreName, sorts } from './labels';
import { placeName } from './languages';

interface Props {
  account: number;
  kind: CatalogKind;
  revision: number;
  category: string;
  categories: string[];
  filters: Filters;
  change: (filters: Filters, category: string) => void;
}

type Option = [value: string, label: string, count?: number];

function Choice({
  label,
  value,
  options,
  choose,
}: {
  label: string;
  value: string;
  options: Option[];
  choose: (value: string) => void;
}) {
  if (!value && !options.length) return null;
  return (
    <select
      aria-label={label}
      className={value ? 'active' : undefined}
      value={value}
      onChange={(e) => {
        choose(e.target.value);
      }}
    >
      <option value="">{label}</option>
      {value && !options.some(([key]) => key === value) && <option value={value}>{value}</option>}
      {options.map(([key, name, count]) => (
        <option key={key} value={key}>
          {name}
          {count ? ' (' + count.toLocaleString('es-ES') + ')' : ''}
        </option>
      ))}
    </select>
  );
}

const span = (from: number, to: number) => String(from) + '-' + String(to);
const without = (filters: Filters, ...keys: (keyof Filters)[]): Filters =>
  Object.fromEntries(Object.entries(filters).filter(([k]) => !keys.includes(k as keyof Filters)));

/** Latest years one by one, then decades. */
function periods(years: Facets['years']): Option[] {
  const recent = years.slice(0, 4).map(([y, n]): Option => [span(y, y), String(y), n]);
  const decades = new Map<number, number>();
  for (const [year, count] of years) {
    const decade = Math.floor(year / 10) * 10;
    decades.set(decade, (decades.get(decade) ?? 0) + count);
  }
  const older = [...decades].map(([decade, n]): Option => [
    span(decade, decade + 9),
    decade >= 2000
      ? 'De ' + String(decade) + ' a ' + String(decade + 9)
      : 'Años ' + String(decade % 100),
    n,
  ]);
  return years.length > 4 ? [...recent, ...older] : recent;
}

export function Refine({ account, kind, revision, category, categories, filters, change }: Props) {
  const [facets, store] = useState<Facets | null>(null);
  useEffect(() => {
    let alive = true;
    void api
      .facets(account, kind)
      .then((found) => {
        if (alive) store(found);
      })
      // The catalog still works by category and search.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [account, kind, revision]);

  function set<K extends keyof Filters>(key: K, value: Filters[K] | '') {
    const rest = without(filters, key);
    change(value ? { ...rest, [key]: value } : rest, category);
  }
  const { from, to, sort, ...others } = filters;
  const active = Object.keys(others).length + Number(!!from) + Number(!!category);
  const best = facets?.heights[0]?.[0] ?? 0;
  const some = (list: Option[]) => (list.length > 1 ? list : []);
  return (
    <div className="refine" role="group" aria-label="Filtros y orden">
      <Choice
        label="Categoría"
        value={category}
        options={categories.map((c) => [c, c])}
        choose={(value) => {
          change(filters, value);
        }}
      />
      <Choice
        label="Género"
        value={filters.genre ?? ''}
        options={(facets?.genres ?? [])
          .map(([key, n]): Option => [key, genreName(key), n])
          .sort((a, b) => a[1].localeCompare(b[1], 'es'))}
        choose={(value) => {
          set('genre', value);
        }}
      />
      <Choice
        label="Idioma"
        value={filters.language ?? ''}
        options={(facets?.languages ?? []).map(([code, n]) => [code, placeName(code), n])}
        choose={(value) => {
          set('language', value);
        }}
      />
      <Choice
        label="Año"
        value={from ? span(from, to ?? from) : ''}
        options={periods(facets?.years ?? [])}
        choose={(value) => {
          const rest = without(filters, 'from', 'to');
          const [start, end] = value.split('-').map(Number);
          change(start && end ? { ...rest, from: start, to: end } : rest, category);
        }}
      />
      <Choice
        label="Nota"
        value={String(filters.rating ?? '')}
        options={
          facets?.rated
            ? [
                ['8', 'Más de 8'],
                ['7', 'Más de 7'],
                ['6', 'Más de 6'],
                ['5', 'Más de 5'],
              ]
            : []
        }
        choose={(value) => {
          set('rating', Number(value));
        }}
      />
      <Choice
        label="Calidad"
        value={String(filters.height ?? '')}
        options={some([
          ...(best >= 2160 ? [['2160', '4K'] as Option] : []),
          ...(best >= 1080 ? [['1080', 'Full HD o más'] as Option] : []),
          ...(best >= 720 ? [['720', 'HD o más'] as Option] : []),
        ])}
        choose={(value) => {
          set('height', Number(value));
        }}
      />
      <Choice
        label="Estado"
        value={filters.state ?? ''}
        options={[
          ['unseen', 'Sin empezar'],
          ['started', 'A medias'],
          ['seen', kind === 'movie' ? 'Vistas' : 'Terminadas'],
        ]}
        choose={(value) => {
          set('state', value as Filters['state'] | '');
        }}
      />
      {active > 0 && (
        <button
          className="clear"
          onClick={() => {
            change(sort ? { sort } : {}, '');
          }}
        >
          <X size={15} />
          Quitar filtros
        </button>
      )}
      <label className="order">
        <ArrowDownUp size={16} aria-hidden />
        <select
          aria-label="Ordenar por"
          className={sort ? 'active' : undefined}
          value={sort ?? ''}
          onChange={(e) => {
            set('sort', e.target.value as Sort);
          }}
        >
          {sorts
            .filter(([key]) => key !== 'rating' || facets?.rated)
            .map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
        </select>
      </label>
    </div>
  );
}
