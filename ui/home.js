// Главная: показатели, график, состав прибыли, доходность по месяцам, карта портфеля, подсказки.
import { h, usd, signed, pct, kzt, num, tone } from './dom.js';
import { indexAt, toDate, brokersOf, forBroker, summarize } from '../js/calc.js';

const MONTHS = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
export const dateText = (serial) => toDate(serial).toLocaleDateString('ru-RU', { timeZone: 'UTC' });
const RANGES = [[31, '1 мес'], [92, '3 мес'], [366, 'Год'], [Infinity, 'Всё']];
// Цвета плиток: у частых бумаг свой, у остальных — из запасного списка по тикеру, поэтому цвет не меняется от доли.
const BRAND = { NVDA: ['#76B900', '#10190A'], MSFT: ['#0067B8', '#FFFFFF'], AMD: ['#E8743B', '#1D0D04'], SPUS: ['#6A4CC2', '#FFFFFF'] };
const SPARE = [['#0F766E', '#FFFFFF'], ['#B3123C', '#FFFFFF'], ['#0B3C68', '#FFFFFF'], ['#F2A600', '#1F1500'], ['#18A0C9', '#04161C'], ['#8A3FA0', '#FFFFFF']];
const colorOf = (t) => (t === null ? ['#9AA3AD', '#14181F'] : BRAND[t] ?? SPARE[[...t].reduce((s, c) => s * 31 + c.charCodeAt(0) >>> 0, 7) % SPARE.length]);

/** Отбор по брокеру: общий для главной, портфеля и сделок. Один брокер — выбирать не из чего. */
export function brokerFilter({ data, state, redraw }) {
  const names = brokersOf(data);
  return names.length > 1 && tabs([['all', 'Все брокеры'], ...names.map((b) => [b, b])], state.broker, (broker) => { state.broker = broker; state.shown = 50; redraw(); }, 'Брокер');
}

export function tabs(list, current, pick, label) {
  return h('div', { class: 'tabs', role: 'group', 'aria-label': label }, list.map(([id, text]) => h('button', { type: 'button', class: 'tab' + (id === current ? ' on' : ''), 'aria-pressed': String(id === current), onclick: () => pick(id) }, text)));
}

/** Делит плитки на две близкие по сумме части и режет по длинной стороне. */
export function split(list, x = 0, y = 0, w = 100, ht = 100, ratio = 1.75) {
  if (!list.length) return [];
  if (list.length === 1) return [{ ...list[0], x, y, w, h: ht }];
  const all = list.reduce((s, t) => s + t.value, 0);
  let n = 1, a = list[0].value;
  while (n < list.length - 1 && Math.abs(all / 2 - a - list[n].value) < Math.abs(all / 2 - a)) a += list[n++].value;
  const f = a / all, one = list.slice(0, n), two = list.slice(n);
  return w * ratio >= ht ? [...split(one, x, y, w * f, ht, ratio), ...split(two, x + w * f, y, w * (1 - f), ht, ratio)] : [...split(one, x, y, w, ht * f, ratio), ...split(two, x, y + ht * f, w, ht * (1 - f), ratio)];
}

function niceTicks(min, max) {
  const raw = (max - min || Math.max(max, 1)) / 4, base = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((k) => k * base >= raw) * base, ticks = [];
  for (let v = Math.floor(min / step) * step; ticks.length < 2 || ticks.at(-1) < max; v += step) ticks.push(v);
  return ticks;
}

function chart(sum, bench, state, redraw) {
  const all = sum.history.points, end = all.at(-1)?.date ?? 0, from = Math.max(indexAt(all.map((p) => p.date), end - state.range), 0), pts = all.slice(from), n = pts.length;
  const head = h('div', { class: 'bar' }, h('h2', {}, 'Стоимость портфеля'), tabs(RANGES, state.range, (range) => { state.range = range; redraw(); }, 'Период графика'));
  if (n < 2) return h('div', { class: 'card' }, head, h('p', { class: 'empty' }, 'График появится, когда накопится история цен.'));
  const withBench = pts.every((p) => p.bench !== null), flat = pts.flatMap((p) => (withBench ? [p.value, p.bench] : [p.value])), ticks = niceTicks(Math.min(...flat), Math.max(...flat));
  const span = pts[n - 1].date - pts[0].date, lo = ticks[0], hi = ticks.at(-1), digits = hi - lo < 10 ? 2 : 0;
  const X = (i) => (pts[i].date - pts[0].date) / span * 100, Y = (v) => 100 - (v - lo) / (hi - lo) * 100, path = (key) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(2)} ${Y(p[key]).toFixed(2)}`).join('');
  const day = h('span', { class: 'mut' }), mine = h('strong'), other = h('strong'), cross = h('path', { class: 'g-cross' }), dot = h('i', { class: 'dot' });
  const show = (i) => {
    day.textContent = dateText(pts[i].date); mine.textContent = usd(pts[i].value); if (withBench) other.textContent = usd(pts[i].bench);
    cross.setAttribute('d', `M${X(i)} 0V100`); dot.style.left = X(i) + '%'; dot.style.top = Y(pts[i].value) + '%';
  };
  show(n - 1);
  const move = (e) => {
    const box = area.getBoundingClientRect(), at = pts[0].date + (e.clientX - box.left) / box.width * span;
    let i = Math.max(indexAt(pts.map((p) => p.date), at), 0);
    if (i < n - 1 && pts[i + 1].date - at < at - pts[i].date) i++;
    show(i);
  };
  const area = h('div', { class: 'area', onpointermove: move, onpointerdown: move, onpointerleave: () => show(n - 1) },
    h('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', role: 'img', 'aria-label': `Стоимость портфеля с ${dateText(pts[0].date)} по ${dateText(end)}: сейчас ${usd(pts[n - 1].value)}` },
      h('path', { class: 'g-line', d: ticks.map((v) => `M0 ${Y(v)}H100`).join('') }), withBench && h('path', { class: 'g-spy', d: path('bench') }), h('path', { class: 'g-main', d: path('value') }), cross), dot);
  return h('div', { class: 'card' }, head,
    h('div', { class: 'legend' }, day, h('span', {}, h('i'), 'Портфель ', mine), withBench && h('span', { class: 'spy' }, h('i'), `Если бы ${bench} `, other)),
    h('div', { class: 'plot' }, h('div', { class: 'axis' }, ticks.map((v) => h('small', { style: { top: Y(v) + '%' } }, usd(v, digits)))), area, h('div', { class: 'ends' }, h('small', {}, dateText(pts[0].date)), h('small', {}, dateText(end)))));
}

function heat(sum) {
  const years = sum.returns, known = years.flatMap((y) => y.months.map((v, m) => ({ v, name: `${MONTHS[m]} ${y.year}` }))).filter((x) => x.v !== null).sort((a, b) => b.v - a.v);
  if (!known.length) return h('div', { class: 'card' }, h('h2', {}, 'Доходность по месяцам, %'), h('p', { class: 'empty' }, 'Появится после первой покупки.'));
  const cell = (v) => {
    if (v === null) return h('td', { class: 'none' });
    const zero = Math.abs(v) < 0.0005, share = 8 + Math.min(Math.abs(v) / 0.12, 1) * 50;
    return h('td', { class: 'v', style: { '--c': v < 0 ? 'var(--bad)' : 'var(--good)', '--p': (zero ? 0 : share).toFixed(0) + '%' } }, (zero ? '' : v < 0 ? '−' : '+') + num(v * 100, Math.abs(v) >= 0.0995 ? 0 : 1));
  };
  const total = (y) => h('td', { class: tone(y.total) }, pct(y.total)), fact = (k, v, note, cls) => h('div', {}, h('small', {}, k), h('strong', { class: cls }, v), h('small', {}, note));
  const best = known[0], worst = known.at(-1), head = (t, cls) => h('th', { scope: 'col', class: cls }, t);
  return h('div', { class: 'card col' }, h('h2', {}, 'Доходность по месяцам, %'), h('small', { class: 'gap' }, 'Без учёта пополнений и продаж'),
    h('table', { class: 'hm w' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'y' }, h('span', { class: 'sr' }, 'Год')), MONTHS.map((m) => head(m)), head('Год', 'total'))),
      h('tbody', {}, years.map((y) => h('tr', {}, h('th', { scope: 'row' }, String(y.year)), y.months.map(cell), total(y))))),
    h('table', { class: 'hm n' }, h('thead', {}, h('tr', {}, head('Месяц'), years.map((y) => head(String(y.year))))),
      h('tbody', {}, MONTHS.map((m, i) => h('tr', {}, h('th', { scope: 'row' }, m), years.map((y) => cell(y.months[i])))), h('tr', {}, h('th', { scope: 'row' }, 'За год'), years.map(total)))),
    h('div', { class: 'facts' }, fact('Лучший месяц', pct(best.v), best.name, tone(best.v)), fact('Худший месяц', pct(worst.v), worst.name, tone(worst.v)), fact('Месяцев в плюсе', `${known.filter((x) => x.v > 0).length} из ${known.length}`, 'за всё время')));
}

function treemap(sum, go) {
  const list = sum.open.map((p) => ({ ticker: p.ticker, value: p.value })), cash = sum.cash > 0 ? sum.cash : 0, all = sum.value + cash;
  if (cash) list.push({ ticker: null, value: cash });
  list.sort((a, b) => b.value - a.value);
  return h('div', { class: 'card' }, h('h2', {}, 'Карта портфеля'), h('small', { class: 'gap', style: { display: 'block' } }, `Размер плитки: доля в активах${cash ? `. Наличные ($): ${num(cash / all * 100, 1)}%` : ''}`),
    list.length ? h('div', { class: 'map' }, split(list).map((t) => {
      const share = t.value / all, small = t.w < 16 || t.h < 20, [bg, ink] = colorOf(t.ticker), text = num(share * 100, 1) + '%', name = `${t.ticker ?? 'Наличные'}: ${text}, ${usd(t.value)}`;
      return h('button', { type: 'button', 'aria-label': name, title: name, onclick: () => go('port'), style: { left: t.x + '%', top: t.y + '%', width: t.w + '%', height: t.h + '%', background: bg, color: ink } },
        h('strong', { style: { 'font-size': share > 0.3 ? '24px' : share > 0.1 ? '19px' : '13px' } }, t.ticker ?? (!small ? 'Наличные' : t.w < 5 ? '' : '$')), !small && h('span', {}, text));
    })) : h('p', { class: 'empty' }, 'Открытых бумаг нет.'));
}

// Цвет закреплён за местом брокера в «Настройках», поэтому не меняется от доли.
const SLICES = ['var(--ln)', 'var(--spy)', '#18A08C', '#9A6BD6', '#C79A1B', '#9AA3AD'];

/** Дуга кольца от доли a до доли b (0..1), радиус 40 вокруг центра 50,50. */
function arc(a, b) {
  const at = (t) => `${(50 + 40 * Math.sin(t * 2 * Math.PI)).toFixed(3)} ${(50 - 40 * Math.cos(t * 2 * Math.PI)).toFixed(3)}`;
  return b - a > 0.9999 ? 'M50 10A40 40 0 1 1 50 90A40 40 0 1 1 50 10' : `M${at(a)}A40 40 0 ${b - a > 0.5 ? 1 : 0} 1 ${at(b)}`;
}

function brokersCard({ data, today, state, redraw }) {
  const list = brokersOf(data).map((name, i) => { const s = summarize(forBroker(data, name), today); return { name, color: SLICES[Math.min(i, SLICES.length - 1)], value: s.value, cash: s.cash, assets: s.assets, total: s.total }; });
  const all = list.reduce((s, b) => s + Math.max(b.assets, 0), 0), pick = (name) => { state.broker = state.broker === name ? 'all' : name; redraw(); };
  let from = 0;
  const slices = list.filter((b) => b.assets > 0).map((b) => { const a = from; from += b.assets / all; return h('path', { d: arc(a, from), class: state.broker !== 'all' && state.broker !== b.name ? 'off' : '', style: { stroke: b.color } }); });
  return h('section', { class: 'card mt' }, h('h2', { class: 'gap' }, 'По брокерам'), h('div', { class: 'brokers' },
    h('div', { class: 'donut' }, h('svg', { viewBox: '0 0 100 100', role: 'img', 'aria-label': `Активы по брокерам: ${list.map((b) => `${b.name} ${all ? num(Math.max(b.assets, 0) / all * 100, 1) : 0}%`).join(', ')}` }, slices), h('div', {}, h('small', {}, 'Всего'), h('strong', {}, usd(all)))),
    h('div', { class: 'blist' }, list.map((b) => h('button', { type: 'button', class: state.broker === b.name ? 'on' : '', 'aria-pressed': String(state.broker === b.name), onclick: () => pick(b.name) },
      h('i', { style: { background: b.color } }), h('span', {}, h('b', {}, b.name), h('small', {}, `бумаги ${usd(b.value)}, наличные ${usd(b.cash)}`)),
      h('span', { class: 'r' }, h('b', {}, `${num(all ? Math.max(b.assets, 0) / all * 100 : 0, 1)}%`), h('small', { class: tone(b.total) }, `прибыль ${signed(b.total)}`)))))));
}

/** Подсказки: доля выше лимита, цель достигнута, ошибки в таблице. */
export function alertsOf(data, sum) {
  const { limit } = data.settings, list = [];
  if (data.problems.length) list.push([`Не прочитаны строки листа «Сделки»: ${data.problems.join(', ')}`, 'проверьте', 'warn']);
  for (const t of sum.oversold) list.push([`${t}: продано больше, чем куплено`, 'проверьте', 'warn']);
  for (const p of sum.open) {
    if (!p.priced) list.push([`${p.ticker}: Google не отдал цену, взята цена последней сделки`, 'нет цены', 'warn']);
    if (p.share > limit) list.push([`${p.ticker} занимает ${num(p.share * 100, 1)}% от стоимости бумаг`, `лимит ${num(limit * 100, 0)}%`, 'warn']);
  }
  for (const w of data.watch) if (w.goal !== null && w.price !== null && w.price <= w.goal) list.push([`${w.ticker} стоит ${usd(w.price)}, цель ${usd(w.goal)}`, 'в зоне входа', 'ok']);
  return list;
}

export function homeScreen(ctx) {
  const { data, whole, sum, state, redraw, go } = ctx, many = brokersOf(data).length > 1, cash = sum.assets ? `${num(sum.cash / sum.assets * 100, 1)}% активов` : 'нет активов';
  const tile = (name, value, note, cls) => h('div', { class: 'card' }, h('small', {}, name), h('b', { class: cls }, value), h('small', {}, note)), { rate, bench } = data.settings;
  const parts = [['Открытые бумаги', 'рост цены с покупки', sum.parts.gain], ['Закрытые сделки', 'продажи за всё время', sum.parts.realized], ['Дивиденды', 'за всё время', sum.parts.dividends], ['Комиссии и налоги', 'по всем сделкам', -sum.parts.costs]], alerts = alertsOf(data, whole);
  return [
    many && h('div', { class: 'gap' }, brokerFilter(ctx)),
    h('section', { class: 'tiles' }, tile('Всего активов', usd(sum.assets), rate ? kzt(sum.assets * rate) : 'курс не загрузился'), tile('Прибыль, всего', signed(sum.total), sum.xirr === null ? 'за всё время' : `${pct(sum.xirr)} годовых`, tone(sum.total)),
      tile('Наличные', usd(sum.cash), cash), tile('За день', signed(sum.day), `${pct(sum.dayPct)} к вчера`, tone(sum.day)), sum.versus === null ? tile(`Против ${bench}`, '—', 'нет истории цен') : tile(`Против ${bench}`, signed(sum.versus), `те же покупки в ${bench}`, tone(sum.versus))),
    h('section', { class: 'two' }, chart(sum, bench, state, redraw), h('div', { class: 'card col' }, h('h2', { class: 'gap' }, 'Из чего сложилась прибыль'),
      parts.map(([name, note, v]) => h('div', { class: 'row' }, h('span', {}, name, h('small', {}, note)), h('b', { class: tone(v) }, signed(v)))), h('div', { class: 'row sum' }, 'Итого', h('span', { class: tone(sum.total) }, signed(sum.total))))),
    h('section', { class: 'two eq' }, heat(sum), treemap(sum, go)),
    many && brokersCard(ctx),
    h('section', { class: 'card mt' }, h('h2', {}, 'На что обратить внимание'), alerts.length ? alerts.map(([text, tag, kind]) => h('div', { class: 'row' }, h('span', {}, text), h('span', { class: `pill ${kind}` }, tag))) : h('p', { class: 'empty' }, 'Ничего срочного.')),
    sum.history.estimated.length > 0 && h('p', { class: 'note' }, h('small', {}, `История цен есть не у всех бумаг. Для ${sum.history.estimated.join(', ')} график и доходность по месяцам посчитаны приблизительно, по ценам ваших сделок. На общую прибыль это не влияет.`)),
  ];
}
