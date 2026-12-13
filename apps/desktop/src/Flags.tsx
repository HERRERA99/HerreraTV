// SPDX-License-Identifier: GPL-3.0-or-later
// Windows has no flag emoji, so flags are drawn. Each one always carries its name.
import type { ComponentType, ReactNode } from 'react';
import {
  AE,
  AL,
  AR,
  AT,
  AU,
  BE,
  BG,
  BR,
  CA,
  CH,
  CL,
  CN,
  CO,
  CZ,
  DE,
  DK,
  DO,
  DZ,
  EC,
  EG,
  ES,
  ES_CT,
  FI,
  FR,
  GB,
  GR,
  HR,
  HU,
  ID,
  IE,
  IL,
  IN,
  IR,
  IT,
  JP,
  KR,
  MA,
  MX,
  NL,
  NO,
  PE,
  PL,
  PT,
  QA,
  RO,
  RS,
  RU,
  SA,
  SE,
  SK,
  TH,
  TN,
  TR,
  UA,
  US,
  UY,
  VE,
  VN,
} from 'country-flag-icons/react/3x2';
import { placeName } from './languages';
import './flags.css';

function draw(content: ReactNode) {
  return function Region() {
    return (
      <svg viewBox="0 0 513 342" aria-hidden>
        {content}
      </svg>
    );
  };
}
const Basque = draw(
  <>
    <path fill="#d52b1e" d="M0 0h513v342H0z" />
    <path stroke="#009b48" strokeWidth="37" d="m0 0 513 342M513 0 0 342" />
    <path stroke="#fff" strokeWidth="37" d="M256.5 0v342M0 171h513" />
  </>,
);
const Galician = draw(
  <>
    <path fill="#fff" d="M0 0h513v342H0z" />
    <path stroke="#0098d0" strokeWidth="72" d="m0 0 513 342" />
  </>,
);

const countries: Record<string, ComponentType> = {
  AE,
  AL,
  AR,
  AT,
  AU,
  BE,
  BG,
  BR,
  CA,
  CH,
  CL,
  CN,
  CO,
  CZ,
  DE,
  DK,
  DO,
  DZ,
  EC,
  EG,
  ES,
  FI,
  FR,
  GB,
  GR,
  HR,
  HU,
  IE,
  IN,
  IT,
  JP,
  KR,
  MA,
  MX,
  NL,
  NO,
  PE,
  PL,
  PT,
  QA,
  RO,
  RS,
  RU,
  SA,
  SE,
  SK,
  TN,
  TR,
  UA,
  US,
  UY,
  VE,
};
const languages: Record<string, ComponentType> = {
  es: ES,
  'es-mx': MX,
  ca: ES_CT,
  gl: Galician,
  eu: Basque,
  en: GB,
  fr: FR,
  de: DE,
  it: IT,
  pt: PT,
  'pt-br': BR,
  nl: NL,
  pl: PL,
  ro: RO,
  ru: RU,
  uk: UA,
  tr: TR,
  ar: SA,
  el: GR,
  sv: SE,
  da: DK,
  no: NO,
  fi: FI,
  cs: CZ,
  sk: SK,
  hu: HU,
  bg: BG,
  hr: HR,
  sr: RS,
  sq: AL,
  he: IL,
  fa: IR,
  hi: IN,
  ja: JP,
  ko: KR,
  zh: CN,
  th: TH,
  vi: VN,
  id: ID,
};

/** Flag of a language (`es`) or a country (`ES`). Falls back to the code. */
export function Flag({ code, named = false }: { code: string; named?: boolean }) {
  const Icon = countries[code] ?? languages[code];
  const name = placeName(code);
  const picture = Icon ? <Icon /> : <b>{code.slice(0, 3).toUpperCase()}</b>;
  return named ? (
    <span className="language">
      <span className="flag" aria-hidden>
        {picture}
      </span>
      {name}
    </span>
  ) : (
    <span className="flag" role="img" aria-label={name} title={name}>
      {picture}
    </span>
  );
}

/** A few flags in a row, and how many were left out. */
export function Flags({ codes, limit = 3 }: { codes: string[]; limit?: number }) {
  if (!codes.length) return null;
  const rest = codes.slice(limit);
  return (
    <span className="flags">
      {codes.slice(0, limit).map((code) => (
        <Flag key={code} code={code} />
      ))}
      {!!rest.length && <em title={rest.map(placeName).join(', ')}>+{rest.length}</em>}
    </span>
  );
}
