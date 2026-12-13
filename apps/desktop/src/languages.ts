// SPDX-License-Identifier: GPL-3.0-or-later
// Language codes used by the catalog, and the ones written in media files.

/** ISO 639-2 code by the short code of the catalog. */
const long: Record<string, string> = {
  es: 'spa',
  'es-mx': 'spa',
  ca: 'cat',
  gl: 'glg',
  eu: 'eus',
  en: 'eng',
  fr: 'fra',
  de: 'deu',
  it: 'ita',
  pt: 'por',
  'pt-br': 'por',
  nl: 'nld',
  pl: 'pol',
  ro: 'ron',
  ru: 'rus',
  uk: 'ukr',
  tr: 'tur',
  ar: 'ara',
  el: 'ell',
  sv: 'swe',
  da: 'dan',
  no: 'nor',
  fi: 'fin',
  cs: 'ces',
  sk: 'slk',
  hu: 'hun',
  bg: 'bul',
  hr: 'hrv',
  sr: 'srp',
  sq: 'sqi',
  he: 'heb',
  fa: 'fas',
  hi: 'hin',
  ja: 'jpn',
  ko: 'kor',
  zh: 'zho',
  th: 'tha',
  vi: 'vie',
  id: 'ind',
};
// Bibliographic codes used by Matroska have no canonical BCP 47 form.
const aliases: Record<string, string> = {
  ger: 'de',
  fre: 'fr',
  dut: 'nl',
  chi: 'zh',
  gre: 'el',
  cze: 'cs',
  slo: 'sk',
  rum: 'ro',
  alb: 'sq',
  per: 'fa',
  baq: 'eu',
  nob: 'no',
  nb: 'no',
  lat: 'es-mx',
  'es-419': 'es-mx',
};
/** Offered in the settings. */
export const common = ['es', 'es-mx', 'ca', 'gl', 'eu', 'en', 'fr', 'de', 'it', 'pt', 'pt-br'];

const names = new Intl.DisplayNames(['es'], { type: 'language', fallback: 'none' });
const regions = new Intl.DisplayNames(['es'], { type: 'region', fallback: 'none' });
const special: Record<string, string> = {
  'es-mx': 'Español latino',
  'pt-br': 'Portugués (Brasil)',
};
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Short code of a tag written in a file, or empty when it says nothing. */
export function normalize(tag: string) {
  const raw = tag.trim().toLowerCase().replace('_', '-');
  if (!raw || raw === 'und' || raw === 'mul' || raw === 'zxx') return '';
  if (Object.hasOwn(long, raw)) return raw;
  const alias = aliases[raw];
  if (alias) return alias;
  try {
    const { language } = new Intl.Locale(raw);
    return aliases[language] ?? language;
  } catch {
    return raw;
  }
}

/** Name in Spanish of a language (`es`) or a country (`ES`). */
export function placeName(code: string) {
  try {
    if (code.length === 2 && code === code.toUpperCase()) return regions.of(code) ?? code;
    return capital(special[code] ?? names.of(code) ?? code);
  } catch {
    return code;
  }
}

/** Codes of a comma-separated list, without repetitions. */
export const codes = (list: string | undefined) => [
  ...new Set(
    (list ?? '')
      .split(/[,;/|]/)
      .map(normalize)
      .filter(Boolean),
  ),
];

/** Preference list for the player, with both spellings of each code. */
export function playerCodes(code: string) {
  const base = code.split('-')[0] ?? '';
  return [...new Set([code, base, long[code] ?? ''])].filter(Boolean).join(',');
}
