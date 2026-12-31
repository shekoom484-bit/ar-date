import { extractArabicDates, parseArabicDate } from '../src/index.js';

const WEEKDAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const KIND_AR: Record<string, string> = { absolute: 'تاريخ مكتوب', relative: 'نسبي', weekday: 'يوم أسبوع' };

const one = document.getElementById('one') as HTMLInputElement;
const out = document.getElementById('out') as HTMLDivElement;
const many = document.getElementById('many') as HTMLTextAreaElement;
const list = document.getElementById('list') as HTMLDivElement;
const chips = document.getElementById('chips') as HTMLDivElement;

const SAMPLES = ['١٢ مارس ٢٠٢٦', 'بكرة', 'بعد ٣ أيام', 'الخميس الجاي', '١٢/٣/٢٠٢٦', 'قبل أسبوعين', 'الشهر اللي فات', '٢٠٢٦-١٢-٣١'];

for (const sample of SAMPLES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip';
  b.textContent = sample;
  b.addEventListener('click', () => {
    one.value = sample;
    render();
  });
  chips.appendChild(b);
}

function longDate(y: number, m: number, d: number): string {
  return `${WEEKDAY_AR[new Date(y, m - 1, d).getDay()]} ${d}/${m}/${y}`;
}

function render(): void {
  const value = one.value;
  const parsed = parseArabicDate(value);
  if (!parsed) {
    out.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'result no';
    box.textContent = value.trim() ? 'مفيش تاريخ مفهوم في النص ده.' : 'اكتب تاريخ.';
    out.appendChild(box);
    return;
  }
  const box = document.createElement('div');
  box.className = 'result ok';
  const big = document.createElement('div');
  big.className = 'big';
  big.textContent = parsed.iso;
  const facts = document.createElement('div');
  facts.className = 'facts';
  const bits: string[] = [
    `<b>اليوم:</b> <bdi>${longDate(parsed.year, parsed.month, parsed.day)}</bdi>`,
    `<b>النوع:</b> ${KIND_AR[parsed.kind]}`,
    `<b>الدقة:</b> ${parsed.precision === 'month' ? 'شهر' : 'يوم'}`,
    `<b>المقروء من النص:</b> <bdi>${parsed.matched}</bdi>`,
  ];
  facts.innerHTML = bits.map((t) => `<span>${t}</span>`).join('');
  box.append(big, facts);
  out.replaceChildren(box);
}

function renderList(): void {
  const text = many.value;
  const found = extractArabicDates(text);
  list.replaceChildren();
  if (found.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'muted small';
    empty.textContent = 'مفيش تواريخ في الرسالة.';
    list.appendChild(empty);
    return;
  }
  for (const r of found) {
    const row = document.createElement('div');
    row.className = 'row';
    const when = document.createElement('span');
    when.className = 'when';
    when.textContent = longDate(r.year, r.month, r.day);
    const what = document.createElement('span');
    what.className = 'muted small';
    what.innerHTML = `<mark>${r.matched}</mark> → <span dir="ltr">${r.iso}</span>`;
    row.append(when, what);
    list.appendChild(row);
  }
}

one.addEventListener('input', render);
many.addEventListener('input', renderList);
render();
renderList();
