// ar-date — Arabic-first date parsing.
// Zero dependencies, ESM, Node 18+ and the browser.

export type DateKind = 'absolute' | 'relative' | 'weekday';
export type Precision = 'day' | 'month';

export interface ParsedArabicDate {
  /** The original input string. */
  input: string;
  /** The exact slice of the input that was understood. */
  matched: string;
  /** Where `matched` starts in `input` (code-unit index). */
  index: number;
  /** Length of `matched` in code units. */
  length: number;
  kind: DateKind;
  precision: Precision;
  year: number;
  /** 1–12 */
  month: number;
  day: number;
  /** yyyy-mm-dd, zero padded. */
  iso: string;
  /** A Date at local midnight for the resolved day (or the 1st for month precision). */
  date: Date;
}

export interface ParseOptions {
  /** Reference "today" for relative expressions. Defaults to now. */
  now?: Date | number | string;
  /** Read `12/03/2026` as month/day/year. Default false (day first). */
  monthFirst?: boolean;
}

// ---------------------------------------------------------------------------
// Normalisation: Arabic-Indic digits, diacritics, tatweel, hamza forms, case.
// Every removed character is dropped from the cleaned string but remembered, so
// matches can be reported against the original text.
// ---------------------------------------------------------------------------

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EXTENDED_INDIC = '۰۱۲۳۴۵۶۷۸۹';
const DROP = /[\u0640\u064B-\u065F\u0670\u06D6-\u06ED\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u066C]/;

function cleanChar(ch: string): string {
  const a = ARABIC_INDIC.indexOf(ch);
  if (a >= 0) return String(a);
  const e = EXTENDED_INDIC.indexOf(ch);
  if (e >= 0) return String(e);
  switch (ch) {
    case 'أ': case 'إ': case 'آ': case 'ٱ': case 'ٲ': case 'ٳ': return 'ا';
    case 'ى': case 'ئ': return 'ي';
    case 'ة': return 'ه';
    case 'ؤ': return 'و';
    case '٫': return '.';
    default: break;
  }
  if (DROP.test(ch)) return '';
  return ch.toLowerCase();
}

interface Cleaned {
  text: string;
  /** cleaned index -> original index */
  pos: number[];
}

export function cleanForMatching(input: string): Cleaned {
  let text = '';
  const pos: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const out = cleanChar(input[i] as string);
    if (out === '') continue;
    for (let k = 0; k < out.length; k++) {
      text += out[k];
      pos.push(i);
    }
  }
  return { text, pos };
}

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits to ASCII digits. */
export function normalizeDigits(input: string): string {
  return cleanForMatching(input).text;
}

// ---------------------------------------------------------------------------
// Month names: Egyptian/Gulf, Levantine, Maghreb and English spellings.
// Keys are already normalised (no hamza, ة -> ه, lowercase).
// ---------------------------------------------------------------------------

const MONTH_NAMES: ReadonlyArray<readonly [string, number]> = [
  // Levantine (longest first so "تشرين الثاني" wins over "تشرين الاول")
  ['كانون الثاني', 1], ['تشرين الثاني', 11], ['كانون الاول', 12], ['تشرين الاول', 10],
  // Egypt / Gulf
  ['يناير', 1], ['فبراير', 2], ['مارس', 3], ['ابريل', 4], ['مايو', 5], ['يونيو', 6],
  ['يوليو', 7], ['اغسطس', 8], ['سبتمبر', 9], ['اكتوبر', 10], ['نوفمبر', 11], ['ديسمبر', 12],
  // Levant
  ['شباط', 2], ['اذار', 3], ['نيسان', 4], ['ايار', 5], ['حزيران', 6], ['تموز', 7],
  ['ايلول', 9], ['اب', 8],
  // Maghreb
  ['جانفي', 1], ['فيفري', 2], ['افريل', 4], ['جويليه', 7], ['اوت', 8], ['ماي', 5], ['جوان', 6],
  // English
  ['january', 1], ['february', 2], ['march', 3], ['april', 4], ['may', 5], ['june', 6],
  ['july', 7], ['august', 8], ['september', 9], ['october', 10], ['november', 11], ['december', 12],
  ['jan', 1], ['feb', 2], ['mar', 3], ['apr', 4], ['jun', 6], ['jul', 7], ['aug', 8],
  ['sep', 9], ['sept', 9], ['oct', 10], ['nov', 11], ['dec', 12],
];

const MONTH_LOOKUP = new Map<string, number>(MONTH_NAMES.map(([name, m]) => [name, m]));

const MONTH_ALT = [...MONTH_NAMES]
  .map(([name]) => name)
  .sort((a, b) => b.length - a.length)
  .join('|');

// ---------------------------------------------------------------------------
// Word lists
// ---------------------------------------------------------------------------

const WEEKDAYS: ReadonlyArray<readonly [string, number]> = [
  ['السبت', 6], ['الاحد', 0], ['الاثنين', 1], ['الثلاثاء', 2], ['الاربعاء', 3],
  ['الخميس', 4], ['الجمعه', 5],
];
const WEEKDAY_LOOKUP = new Map<string, number>(WEEKDAYS.map(([n, d]) => [n, d]));
const WEEKDAY_ALT = WEEKDAYS.map(([n]) => n).join('|');

// written already normalised: ة -> ه. Both with and without the article, so
// "الخميس الجاي", "الخميس اللي جاي" and "الخميس جاي" all read the same way.
const NEXT_WORDS =
  'الجايه|القادمه|المقبله|الجاي|القادم|المقبل|الجي|جايه|قادمه|مقبله|جاي|قادم|مقبل';
const PREV_WORDS =
  'اللي فاتت|اللي فات|اللي مضى|الماضيه|الماضي|الفايت|فاتت|فات|ماضيه|ماضي|مضى|فايت';

/** True when a day/period tail points backwards (فات، الماضي …). */
function pointsBackwards(word: string): boolean {
  return /فات|ماض|مضى|فايت/u.test(word);
}

interface Candidate {
  start: number;
  end: number;
  kind: DateKind;
  precision: Precision;
  y: number;
  m: number;
  d: number;
  /** Matched a date-shaped span but the date does not exist; blocks weaker patterns. */
  invalid?: boolean;
}

const L = '(?<![\\p{L}\\p{N}])'; // not glued to a letter/digit before
const R = '(?![\\p{L}\\p{N}])';  // not glued after

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

function expandYear(raw: number): number {
  if (raw >= 100) return raw;
  return raw < 70 ? 2000 + raw : 1900 + raw;
}

function isValidParts(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || y < 1000 || y > 2999) return false;
  if (!Number.isInteger(m) || m < 1 || m > 12) return false;
  if (!Number.isInteger(d) || d < 1) return false;
  return d <= daysInMonth(y, m);
}

interface Ymd { y: number; m: number; d: number }

function today(options: ParseOptions): Ymd {
  const base = options.now === undefined ? new Date() : new Date(options.now);
  if (Number.isNaN(base.getTime())) throw new TypeError('ar-date: options.now is not a valid date');
  return { y: base.getFullYear(), m: base.getMonth() + 1, d: base.getDate() };
}

function shift(base: Ymd, delta: { days?: number; months?: number; years?: number }): Ymd {
  const date = new Date(base.y, base.m - 1, base.d);
  if (delta.years) date.setFullYear(date.getFullYear() + delta.years);
  if (delta.months) {
    const targetMonth = date.getMonth() + delta.months;
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(targetMonth);
    date.setDate(Math.min(day, daysInMonth(date.getFullYear(), date.getMonth() + 1)));
  }
  if (delta.days) date.setDate(date.getDate() + delta.days);
  return { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() };
}

function resolveWeekday(base: Ymd, target: number, strictlyAfter: boolean): Ymd {
  const date = new Date(base.y, base.m - 1, base.d);
  let diff = (target - date.getDay() + 7) % 7;
  if (strictlyAfter && diff === 0) diff = 7;
  date.setDate(date.getDate() + diff);
  return { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate() };
}

// ---------------------------------------------------------------------------
// Pattern tables
// ---------------------------------------------------------------------------

type Matcher = (text: string, options: ParseOptions) => Candidate[];

const ABSOLUTE: Matcher = (text, options) => {
  const out: Candidate[] = [];

  // 2026-03-12 / 2026/3/12
  for (const m of text.matchAll(new RegExp(`${L}(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})${R}`, 'g'))) {
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'absolute', precision: 'day', y, m: mo, d, invalid: !isValidParts(y, mo, d) });
  }

  // 12/03/2026 or 12-3-26
  for (const m of text.matchAll(new RegExp(`${L}(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{2,4})${R}`, 'g'))) {
    const first = Number(m[1]), second = Number(m[2]);
    const y = expandYear(Number(m[3]));
    const d = options.monthFirst ? second : first;
    const mo = options.monthFirst ? first : second;
    out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'absolute', precision: 'day', y, m: mo, d, invalid: !isValidParts(y, mo, d) });
  }

  // 12/03 (current year)
  for (const m of text.matchAll(new RegExp(`${L}(\\d{1,2})[-/.](\\d{1,2})${R}`, 'g'))) {
    const first = Number(m[1]), second = Number(m[2]);
    const y = today(options).y;
    const d = options.monthFirst ? second : first;
    const mo = options.monthFirst ? first : second;
    if (isValidParts(y, mo, d)) out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'absolute', precision: 'day', y, m: mo, d });
  }

  // 12 مارس 2026 / ١٢ من مارس / 12 March
  for (const m of text.matchAll(new RegExp(`${L}(\\d{1,2})\\s*(?:من\\s+)?(${MONTH_ALT})\\s*(?:[,،]?\\s*(\\d{4}))?${R}`, 'gu'))) {
    const d = Number(m[1]);
    const mo = MONTH_LOOKUP.get(m[2]!)!;
    const y = m[3] ? Number(m[3]) : today(options).y;
    out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'absolute', precision: 'day', y, m: mo, d, invalid: !isValidParts(y, mo, d) });
  }

  // مارس 12 2026 (English order) — only when a 4-digit year follows, to avoid reading "مارس 2026" as a day
  for (const m of text.matchAll(new RegExp(`${L}(${MONTH_ALT})\\s+(\\d{1,2})\\s*,?\\s*(\\d{4})${R}`, 'gu'))) {
    const mo = MONTH_LOOKUP.get(m[1]!)!;
    const d = Number(m[2]);
    const y = Number(m[3]);
    out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'absolute', precision: 'day', y, m: mo, d, invalid: !isValidParts(y, mo, d) });
  }

  // مارس 2026 / March 2026
  for (const m of text.matchAll(new RegExp(`${L}(${MONTH_ALT})\\s*(?:سنه\\s+|عام\\s+)?(\\d{4})${R}`, 'gu'))) {
    const mo = MONTH_LOOKUP.get(m[1]!)!;
    const y = Number(m[2]);
    if (isValidParts(y, mo, 1)) out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'absolute', precision: 'month', y, m: mo, d: 1 });
  }

  // bare month name: "شهر مارس" or "مارس"
  for (const m of text.matchAll(new RegExp(`${L}(?:شهر\\s+)?(${MONTH_ALT})${R}`, 'gu'))) {
    const mo = MONTH_LOOKUP.get(m[1]!)!;
    const y = today(options).y;
    out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'absolute', precision: 'month', y, m: mo, d: 1 });
  }

  return out;
};

const UNITS: ReadonlyArray<readonly [string, { days?: number; months?: number; years?: number }]> = [
  ['ايام', { days: 1 }], ['يوم', { days: 1 }],
  ['اسابيع', { days: 7 }], ['اسبوع', { days: 7 }],
  ['شهور', { months: 1 }], ['اشهر', { months: 1 }], ['شهر', { months: 1 }],
  ['سنوات', { years: 1 }], ['سنين', { years: 1 }], ['سنه', { years: 1 }],
  ['اعوام', { years: 1 }], ['عام', { years: 1 }],
];
const UNIT_LOOKUP = new Map(UNITS.map(([n, u]) => [n, u]));
const UNIT_ALT = UNITS.map(([n]) => n).join('|');

const DUALS = new Map<string, { days?: number; months?: number; years?: number }>([
  ['يومين', { days: 2 }],
  ['اسبوعين', { days: 14 }],
  ['شهرين', { months: 2 }],
  ['سنتين', { years: 2 }],
  ['عامين', { years: 2 }],
]);
const DUAL_ALT = [...DUALS.keys()].join('|');

const RELATIVE: Matcher = (text, options) => {
  const out: Candidate[] = [];
  const base = today(options);

  const push = (m: RegExpMatchArray, delta: { days?: number; months?: number; years?: number }, forward: boolean) => {
    const sign = forward ? 1 : -1;
    const scaled: { days?: number; months?: number; years?: number } = {};
    if (delta.days) scaled.days = sign * delta.days;
    if (delta.months) scaled.months = sign * delta.months;
    if (delta.years) scaled.years = sign * delta.years;
    const ymd = shift(base, scaled);
    out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'relative', precision: 'day', y: ymd.y, m: ymd.m, d: ymd.d });
  };

  // بعد يومين / قبل شهرين
  for (const m of text.matchAll(new RegExp(`${L}(بعد|خلال|قبل|من)\\s+(${DUAL_ALT})${R}`, 'gu'))) {
    push(m, DUALS.get(m[2]!)!, m[1] !== 'قبل' && m[1] !== 'من');
  }

  // بعد ٣ أيام / من ٥ شهور
  for (const m of text.matchAll(new RegExp(`${L}(بعد|خلال|قبل|من)\\s+(\\d{1,3})\\s+(${UNIT_ALT})${R}`, 'gu'))) {
    const unit = UNIT_LOOKUP.get(m[3]!)!;
    const n = Number(m[2]);
    if (n === 0) continue;
    push(m, { days: unit.days && unit.days * n, months: unit.months && unit.months * n, years: unit.years && unit.years * n }, m[1] !== 'قبل' && m[1] !== 'من');
  }

  // بعد يوم / قبل شهر
  for (const m of text.matchAll(new RegExp(`${L}(بعد|خلال|قبل|من)\\s+(${UNIT_ALT})${R}`, 'gu'))) {
    const unit = UNIT_LOOKUP.get(m[2]!)!;
    push(m, unit, m[1] !== 'قبل' && m[1] !== 'من');
  }

  // اليوم / النهارده / بكرة / امبارح
  const DAY_WORDS = new Map<string, number>([
    ['النهارده', 0], ['النهارده', 0], ['اليوم', 0],
    ['بكره', 1], ['بكرا', 1], ['غدا', 1], ['غد', 1],
    ['امبارح', -1], ['مبارح', -1], ['امس', -1], ['البارحه', -1],
  ]);
  const dayAlt = [...DAY_WORDS.keys()].join('|');
  for (const m of text.matchAll(new RegExp(`${L}(${dayAlt})${R}`, 'gu'))) {
    const ymd = shift(base, { days: DAY_WORDS.get(m[1]!)! });
    out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'relative', precision: 'day', y: ymd.y, m: ymd.m, d: ymd.d });
  }

  // الأسبوع الجاي / الشهر اللي فات
  const PERIODS: ReadonlyArray<readonly [string, { days?: number; months?: number; years?: number }]> = [
    ['اسبوع', { days: 7 }], ['شهر', { months: 1 }], ['سنه', { years: 1 }], ['عام', { years: 1 }],
  ];
  const periodAlt = PERIODS.map(([n]) => n).join('|');
  for (const m of text.matchAll(new RegExp(`${L}(?:ال)?(${periodAlt})\\s+(?:(?:اللي|ال)\\s+)?(${NEXT_WORDS}|${PREV_WORDS})${R}`, 'gu'))) {
    const period = PERIODS.find(([n]) => n === m[1])![1];
    const word = m[2]!;
    const forward = !pointsBackwards(word);
    const sign = forward ? 1 : -1;
    const ymd = shift(base, {
      days: period.days && sign * period.days,
      months: period.months && sign * period.months,
      years: period.years && sign * period.years,
    });
    out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'relative', precision: 'day', y: ymd.y, m: ymd.m, d: ymd.d });
  }

  return out;
};

const WEEKDAY: Matcher = (text, options) => {
  const out: Candidate[] = [];
  const base = today(options);
  for (const m of text.matchAll(new RegExp(`${L}(${WEEKDAY_ALT})(?:\\s+(?:(?:اللي|ال)\\s+)?(${NEXT_WORDS}|${PREV_WORDS}))?${R}`, 'gu'))) {
    const target = WEEKDAY_LOOKUP.get(m[1]!)!;
    const tail = m[2];
    let ymd: Ymd;
    if (tail && pointsBackwards(tail)) {
      const back = new Date(base.y, base.m - 1, base.d);
      let diff = (back.getDay() - target + 7) % 7;
      if (diff === 0) diff = 7;
      back.setDate(back.getDate() - diff);
      ymd = { y: back.getFullYear(), m: back.getMonth() + 1, d: back.getDate() };
    } else {
      ymd = resolveWeekday(base, target, Boolean(tail));
    }
    out.push({ start: m.index!, end: m.index! + m[0].length, kind: 'weekday', precision: 'day', y: ymd.y, m: ymd.m, d: ymd.d });
  }
  return out;
};

const MATCHERS: Matcher[] = [ABSOLUTE, RELATIVE, WEEKDAY];

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function toResult(input: string, cleaned: Cleaned, c: Candidate): ParsedArabicDate {
  const start = cleaned.pos[c.start] ?? 0;
  const last = cleaned.pos[c.end - 1] ?? start;
  return {
    input,
    matched: input.slice(start, last + 1),
    index: start,
    length: last + 1 - start,
    kind: c.kind,
    precision: c.precision,
    year: c.y,
    month: c.m,
    day: c.d,
    iso: `${c.y}-${pad(c.m)}-${pad(c.d)}`,
    date: new Date(c.y, c.m - 1, c.d),
  };
}

function candidates(input: string, options: ParseOptions): Candidate[] {
  if (typeof input !== 'string' || input.trim() === '') return [];
  const cleaned = cleanForMatching(input);
  const found: Candidate[] = [];
  for (const matcher of MATCHERS) found.push(...matcher(cleaned.text, options));

  // earliest start first; on a tie the longer match wins
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: Candidate[] = [];
  for (const c of found) {
    const overlaps = kept.some((k) => c.start < k.end && k.start < c.end);
    if (!overlaps) kept.push(c);
  }
  // "الاثنين ٥ يناير" is one date, not a weekday plus a date: when a weekday is
  // immediately followed by an explicit date, the explicit one wins.
  const withoutShadowed = kept.filter(
    (c) => !(c.kind === 'weekday' && kept.some((k) => k.kind === 'absolute' && k.start >= c.end && k.start - c.end <= 3)),
  );
  return withoutShadowed.filter((c) => !c.invalid);
}

/**
 * Parse the first Arabic date in a string.
 * Returns `null` when nothing is recognised.
 */
export function parseArabicDate(input: string, options: ParseOptions = {}): ParsedArabicDate | null {
  const cleaned = cleanForMatching(input ?? '');
  const first = candidates(input, options)[0];
  return first ? toResult(input, cleaned, first) : null;
}

/**
 * Parse every date in a longer text, in the order they appear.
 * Useful for OCR output, chat messages and free-text forms.
 */
export function extractArabicDates(input: string, options: ParseOptions = {}): ParsedArabicDate[] {
  const cleaned = cleanForMatching(input ?? '');
  return candidates(input, options).map((c) => toResult(input, cleaned, c));
}

/** Arabic-Indic digits for display (٠١٢…), the inverse of `normalizeDigits` for digits. */
export function toArabicDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => ARABIC_INDIC[Number(d)] as string);
}
