import { describe, expect, it } from 'vitest';
import { extractArabicDates, normalizeDigits, parseArabicDate, toArabicDigits } from '../src/index.js';

// Tuesday 10 March 2026, local midnight.
const now = new Date(2026, 2, 10);
const opts = { now };

function iso(input: string, extra: Record<string, unknown> = {}) {
  const r = parseArabicDate(input, { ...opts, ...extra });
  return r ? r.iso : null;
}

describe('absolute dates', () => {
  it('reads day + Arabic month + year', () => {
    expect(iso('١٢ مارس ٢٠٢٦')).toBe('2026-03-12');
    expect(iso('12 مارس 2026')).toBe('2026-03-12');
    expect(iso('١٢ من مارس ٢٠٢٦')).toBe('2026-03-12');
  });

  it('reads ISO order', () => {
    expect(iso('2026-03-12')).toBe('2026-03-12');
    expect(iso('2026/3/12')).toBe('2026-03-12');
  });

  it('reads numeric day/month/year as day first by default', () => {
    expect(iso('12/3/2026')).toBe('2026-03-12');
    expect(iso('١٢-٣-٢٠٢٦')).toBe('2026-03-12');
    expect(iso('12/3/2026', { monthFirst: true })).toBe('2026-12-03');
  });

  it('expands two-digit years', () => {
    expect(iso('12/3/26')).toBe('2026-03-12');
    expect(iso('12/3/99')).toBe('1999-03-12');
  });

  it('uses the current year when none is given', () => {
    expect(iso('٥/٣')).toBe('2026-03-05');
    expect(iso('٥ مارس')).toBe('2026-03-05');
  });

  it('understands Levantine, Maghreb and English month names', () => {
    expect(iso('١٢ نيسان ٢٠٢٦')).toBe('2026-04-12');
    expect(iso('١٢ تشرين الثاني ٢٠٢٦')).toBe('2026-11-12');
    expect(iso('١٢ جانفي ٢٠٢٦')).toBe('2026-01-12');
    expect(iso('١٢ اوت ٢٠٢٦')).toBe('2026-08-12');
    expect(iso('12 March 2026')).toBe('2026-03-12');
    expect(iso('March 12, 2026')).toBe('2026-03-12');
  });

  it('ignores diacritics and tatweel', () => {
    expect(iso('١٢ مَارِس ٢٠٢٦')).toBe('2026-03-12');
    expect(iso('١٢ مــارس ٢٠٢٦')).toBe('2026-03-12');
  });

  it('returns month precision when only a month and year are given', () => {
    const r = parseArabicDate('مارس ٢٠٢٥', opts);
    expect(r?.precision).toBe('month');
    expect(r?.iso).toBe('2025-03-01');
    expect(parseArabicDate('مارس', opts)?.iso).toBe('2026-03-01');
  });

  it('rejects days that do not exist', () => {
    expect(iso('٣١ فبراير ٢٠٢٦')).toBeNull();
    expect(iso('2026-02-30')).toBeNull();
    expect(iso('31/4/2026')).toBeNull();
    expect(extractArabicDates('٣١ فبراير ٢٠٢٦ أو ١٢ مارس ٢٠٢٦', opts).map((r) => r.iso)).toEqual(['2026-03-12']);
  });

  it('accepts 29 February in a leap year only', () => {
    expect(iso('29/2/2028')).toBe('2028-02-29');
    expect(iso('29/2/2027')).toBeNull();
  });
});

describe('relative dates', () => {
  it('reads today, tomorrow and yesterday', () => {
    expect(iso('النهاردة')).toBe('2026-03-10');
    expect(iso('اليوم')).toBe('2026-03-10');
    expect(iso('بكرة')).toBe('2026-03-11');
    expect(iso('غدًا')).toBe('2026-03-11');
    expect(iso('امبارح')).toBe('2026-03-09');
    expect(iso('أمس')).toBe('2026-03-09');
  });

  it('reads بعد/قبل with numbers and duals', () => {
    expect(iso('بعد ٣ أيام')).toBe('2026-03-13');
    expect(iso('بعد يومين')).toBe('2026-03-12');
    expect(iso('قبل ٣ أيام')).toBe('2026-03-07');
    expect(iso('قبل أسبوعين')).toBe('2026-02-24');
    expect(iso('من يومين')).toBe('2026-03-08');
    expect(iso('بعد يوم')).toBe('2026-03-11');
  });

  it('reads weeks, months and years', () => {
    expect(iso('بعد أسبوع')).toBe('2026-03-17');
    expect(iso('بعد شهرين')).toBe('2026-05-10');
    expect(iso('بعد سنه')).toBe('2027-03-10');
    expect(iso('من ٥ شهور')).toBe('2025-10-10');
  });

  it('clamps the day when the target month is shorter', () => {
    expect(iso('بعد شهر', { now: new Date(2026, 0, 31) })).toBe('2026-02-28');
  });

  it('reads next/last week, month and year', () => {
    expect(iso('الأسبوع الجاي')).toBe('2026-03-17');
    expect(iso('الأسبوع اللي فات')).toBe('2026-03-03');
    expect(iso('الشهر الجاي')).toBe('2026-04-10');
    expect(iso('الشهر الماضي')).toBe('2026-02-10');
    expect(iso('السنة الجاية')).toBe('2027-03-10');
  });
});

describe('weekdays', () => {
  it('finds the coming weekday', () => {
    expect(iso('الخميس')).toBe('2026-03-12');
    expect(iso('الخميس الجاي')).toBe('2026-03-12');
    expect(iso('الجمعة')).toBe('2026-03-13');
    expect(iso('الثلاثاء')).toBe('2026-03-10');
  });

  it('goes strictly forward when the day is today and الجاي is used', () => {
    expect(iso('الثلاثاء الجاي')).toBe('2026-03-17');
  });

  it('goes back for الماضي', () => {
    expect(iso('الخميس الماضي')).toBe('2026-03-05');
  });
});

describe('reporting the match', () => {
  it('reports the matched slice of the original text', () => {
    const r = parseArabicDate('الاجتماع يوم ١٢ مارس ٢٠٢٦ الساعة ٥', opts);
    expect(r?.matched).toBe('١٢ مارس ٢٠٢٦');
    expect(r?.index).toBe('الاجتماع يوم '.length);
    expect(r?.iso).toBe('2026-03-12');
  });

  it('lets an explicit date beat the weekday written before it', () => {
    const r = parseArabicDate('الاثنين ٥ يناير', opts);
    expect(r?.kind).toBe('absolute');
    expect(r?.matched).toBe('٥ يناير');
    expect(r?.iso).toBe('2026-01-05');
  });

  it('reads the tail of "الخميس اللي جاي" as part of the match', () => {
    const r = parseArabicDate('الخميس اللي جاي', opts);
    expect(r?.matched).toBe('الخميس اللي جاي');
    expect(r?.iso).toBe('2026-03-12');
  });

  it('keeps the original digits in matched even after normalisation', () => {
    const r = parseArabicDate('التاريخ ٢٠٢٦-٠٣-١٢', opts);
    expect(r?.matched).toBe('٢٠٢٦-٠٣-١٢');
  });
});

describe('extraction', () => {
  it('finds every date in a sentence in order', () => {
    const text = 'الاجتماع ١٢ مارس ٢٠٢٦، واللي بعده ٢٠ نيسان ٢٠٢٦، وأخر واحد بكرة.';
    const found = extractArabicDates(text, opts);
    expect(found.map((r) => r.iso)).toEqual(['2026-03-12', '2026-04-20', '2026-03-11']);
  });

  it('does not report the same date twice', () => {
    expect(extractArabicDates('١٢ مارس ٢٠٢٦', opts)).toHaveLength(1);
    expect(extractArabicDates('مارس ٢٠٢٦', opts)).toHaveLength(1);
  });

  it('returns an empty list when there is nothing to read', () => {
    expect(extractArabicDates('مفيش تاريخ هنا', opts)).toEqual([]);
    expect(parseArabicDate('', opts)).toBeNull();
    expect(parseArabicDate('   ', opts)).toBeNull();
  });
});

describe('helpers', () => {
  it('normalises Arabic-Indic and Persian digits', () => {
    expect(normalizeDigits('١٢٣٤٥٦٧٨٩٠')).toBe('1234567890');
    expect(normalizeDigits('۱۲۳')).toBe('123');
  });

  it('turns ASCII digits into Arabic-Indic', () => {
    expect(toArabicDigits('2026-03-12')).toBe('٢٠٢٦-٠٣-١٢');
  });
});
