// Портфель, сделки, наблюдение: таблицы. Колонки с классом w скрыты на телефоне, строки n видны только там.
import { h, icon, usd, signed, pct, kzt, num, qty, price, tone, readNumber } from './dom.js';
import { dateText, tabs, brokerFilter } from './home.js';
import { amountOf, costOf, riskOf, ACCOUNT_FEE, BUY, SELL, DIVIDEND } from '../js/calc.js';
import { swipeToDelete } from './swipe.js';

const td = (cls, ...c) => h('td', { class: cls }, ...c), name = (...c) => h('th', { scope: 'row', class: 'l' }, ...c);

/** Сравнение для сортировки: пустые значения всегда внизу. */
export function compare(a, b, dir) {
  if (a === null || b === null) return (a === null) - (b === null);
  return (typeof a === 'string' ? a.localeCompare(b, 'ru') : a - b) * dir;
}

/**
 * Таблица с сортировкой по заголовку. cols: { id, text, cls, key } — key берёт из записи число, строку или null.
 * sort: { id, dir } хранится в state.sort[table]; bottom — строки, которые всегда внизу.
 */
function sorted({ table, cols, items, row, start, state, redraw, empty, bottom = [], limit = Infinity }) {
  if (!items.length && !bottom.length) return h('div', { class: 'card' }, h('p', { class: 'empty' }, empty));
  const sort = state.sort[table] ?? start, col = cols.find((c) => c.id === sort.id), text = (c) => typeof (items.find((x) => c.key(x) !== null) && c.key(items.find((x) => c.key(x) !== null))) === 'string';
  const pick = (c, flip = true) => { state.sort[table] = { id: c.id, dir: c.id === sort.id && flip ? -sort.dir : text(c) ? 1 : -1 }; redraw(); };
  const list = [...items].sort((a, b) => compare(col.key(a), col.key(b), sort.dir)), arrow = sort.dir > 0 ? 'up' : 'down';
  return h('div', { class: 'card' },
    h('div', { class: 'n' }, h('div', { class: 'sortbar' }, h('select', { class: 'field', 'aria-label': 'Сортировать по', onchange: (e) => pick(cols.find((c) => c.id === e.target.value), false) }, cols.map((c) => h('option', { value: c.id, selected: c.id === sort.id }, c.text))),
      h('button', { type: 'button', class: 'btn icon', 'aria-label': sort.dir > 0 ? 'По возрастанию, изменить' : 'По убыванию, изменить', onclick: () => pick(col) }, icon(arrow)))),
    h('table', { class: 't' }, h('thead', {}, h('tr', {}, cols.map((c) => c.only !== 'phone' && h('th', { scope: 'col', class: c.cls, 'aria-sort': c.id === sort.id ? (sort.dir > 0 ? 'ascending' : 'descending') : null }, h('button', { type: 'button', class: 'sorter', onclick: () => pick(c) }, c.text, h('span', { class: 'mark', 'aria-hidden': 'true' }, c.id === sort.id ? (sort.dir > 0 ? '↑' : '↓') : '')))))),
      h('tbody', {}, list.slice(0, limit).map(row), bottom)));
}

function openTable(ctx) {
  const { data, sum, state, redraw } = ctx, { rate } = data.settings, share = (v) => (sum.assets ? num(v / sum.assets * 100, 1) : '0') + '%', money = (v) => [h('b', {}, usd(v)), rate && h('small', {}, kzt(v * rate))];
  const bottom = [...sum.cashBy.map((c) => h('tr', { class: 'cash' }, name(h('b', {}, 'Наличные'), h('small', {}, c.broker)), td('w'), td('w'), td('w'), td('', money(c.now)), td(''), td('w', share(c.now)), td('w', c.broker))),
    (sum.open.length || sum.cashBy.length) && h('tr', { class: 'total' }, name(h('b', {}, 'Итого')), td('w'), td('w'), td('w'), td('', money(sum.assets)), td(tone(sum.parts.gain), h('b', {}, signed(sum.parts.gain))), td('w', sum.assets ? '100%' : ''), td('w'))].filter(Boolean);
  return sorted({ table: 'open', state, redraw, bottom, empty: 'Открытых бумаг нет.', start: { id: 'value', dir: -1 }, items: sum.open,
    cols: [{ id: 'ticker', text: 'Бумага', cls: 'l', key: (p) => p.ticker }, { id: 'qty', text: 'Кол-во', cls: 'w', key: (p) => p.qty }, { id: 'avg', text: 'Средняя', cls: 'w', key: (p) => p.avg }, { id: 'price', text: 'Сейчас', cls: 'w', key: (p) => p.price },
      { id: 'value', text: 'Стоимость', key: (p) => p.value }, { id: 'gain', text: 'Прибыль', key: (p) => p.gain }, { id: 'share', text: 'Доля', cls: 'w', key: (p) => p.value }, { id: 'broker', text: 'Где лежит', cls: 'w', key: (p) => held(p)[0]?.[0] ?? null }],
    row: (p) => h('tr', {}, name(h('b', {}, p.ticker), h('small', { class: 'w' }, p.name), h('small', { class: 'n' }, `${qty(p.qty)} шт. по ${price(p.avg)}`)), td('w', qty(p.qty)), td('w', price(p.avg)), td('w', price(p.price)),
      td('', money(p.value)), td(tone(p.gain), h('b', {}, signed(p.gain)), h('span', {}, pct(p.gain / p.cost))), td('w', share(p.value)), td('w', held(p).map(([b, q]) => `${b} ${qty(q)}`).join(', '))) });
}
const held = (p) => [...p.brokers].filter(([, q]) => q > 1e-6);

const closedTable = ({ sum, state, redraw }) => sorted({ table: 'closed', state, redraw, empty: 'Продаж ещё не было.', start: { id: 'exit', dir: -1 }, items: sum.closed,
  cols: [{ id: 'ticker', text: 'Бумага', cls: 'l', key: (p) => p.ticker }, { id: 'exit', text: 'Срок', cls: 'w', key: (p) => p.exit }, { id: 'in', text: 'Вход', key: (p) => p.soldCost / p.soldQty }, { id: 'out', text: 'Выход', key: (p) => p.soldSum / p.soldQty },
    { id: 'costs', text: 'Комиссии', cls: 'w', key: (p) => p.costs }, { id: 'dividends', text: 'Дивиденды', cls: 'w', key: (p) => p.dividends }, { id: 'net', text: 'Итог', key: (p) => p.net }, { id: 'pct', text: 'Итог, %', only: 'phone', key: (p) => p.pct }],
  row: (p) => h('tr', {}, name(h('b', {}, p.ticker), h('small', {}, p.partial ? 'продана частично' : `${p.days} дн.`)), td('w', `${dateText(p.first)} — ${dateText(p.exit)}`), td('', price(p.soldCost / p.soldQty)), td('', price(p.soldSum / p.soldQty)),
    td('w', usd(p.costs)), td('w', usd(p.dividends)), td(tone(p.net), h('b', {}, signed(p.net)), h('span', {}, pct(p.pct)))) });

function riskTable({ data, sum, state, redraw }) {
  const { dates, series } = data.prices, move = (v, cls = '') => td(v === null ? cls : `${cls} ${tone(v)}`, v === null ? '—' : pct(v));
  const items = [...new Set([...sum.open.map((p) => p.ticker), data.settings.bench])].flatMap((ticker) => { const r = riskOf(series.get(ticker), dates); return r ? [{ ticker, ...r }] : []; });
  return sorted({ table: 'risk', state, redraw, empty: 'Нет истории цен для расчёта риска.', start: { id: 'vol', dir: -1 }, items,
    cols: [{ id: 'ticker', text: 'Бумага', cls: 'l', key: (r) => r.ticker }, { id: 'week', text: 'Неделя', key: (r) => r.week }, { id: 'month', text: 'Месяц', key: (r) => r.month }, { id: 'quarter', text: '3 месяца', key: (r) => r.quarter },
      { id: 'vol', text: 'Волатильность', cls: 'w', key: (r) => r.vol }, { id: 'drawdown', text: 'Просадка', cls: 'w', key: (r) => r.drawdown }, { id: 'level', text: 'Риск', cls: 'w', key: (r) => r.vol }],
    row: (r) => h('tr', {}, name(h('b', {}, r.ticker), h('small', { class: 'n' }, `риск ${r.level}`)), move(r.week), move(r.month), move(r.quarter), td('w', r.vol === null ? '—' : num(r.vol * 100, 0) + '%'), td('w', r.drawdown < -0.0005 ? '−' + num(r.drawdown * 100, 1) + '%' : '0%'), td('w', r.level)) });
}

export function portScreen(ctx) {
  const { state, redraw } = ctx, pick = tabs([['open', 'Открытые'], ['closed', 'Закрытые'], ['risk', 'Риск']], state.tab, (tab) => { state.tab = tab; redraw(); }, 'Вид портфеля');
  const note = state.tab === 'risk' ? 'Волатильность за полгода, в пересчёте на год. Просадка от самой высокой цены за год.' : state.tab === 'closed' ? 'Итог с учётом комиссий, налогов и дивидендов бумаги.' : null;
  return [h('div', { class: 'filters' }, pick, brokerFilter(ctx)), state.tab === 'open' ? openTable(ctx) : state.tab === 'closed' ? closedTable(ctx) : riskTable(ctx), note && h('p', { class: 'note' }, h('small', {}, note))];
}

const dealSum = (d) => (d.op === ACCOUNT_FEE ? -costOf(d) : amountOf(d)), isTrade = (d) => d.op === BUY || d.op === SELL;
export function dealsScreen(ctx) {
  const { data, state, redraw } = ctx, place = h('div'), PAGE = 50;
  const draw = () => {
    const found = data.deals.filter((d) => (state.broker === 'all' || d.broker === state.broker) && (state.kind === 'all' || d.op === state.kind) && d.ticker.includes(state.find.trim().toUpperCase())).sort((a, b) => b.date - a.date || b.row - a.row);
    place.replaceChildren(sorted({ table: 'deals', state, redraw: draw, limit: state.shown, empty: 'Таких сделок нет. Измените тикер, брокера или вид операции.', start: { id: 'date', dir: -1 }, items: found,
      cols: [{ id: 'date', text: 'Дата', cls: 'l w', key: (d) => d.date }, { id: 'ticker', text: 'Бумага', cls: 'l', key: (d) => d.ticker }, { id: 'op', text: 'Операция', cls: 'l w', key: (d) => d.op }, { id: 'qty', text: 'Кол-во', cls: 'w', key: (d) => (isTrade(d) ? d.qty : null) }, { id: 'price', text: 'Цена', cls: 'w', key: (d) => (isTrade(d) ? d.price : null) },
        { id: 'cost', text: 'Комиссия', cls: 'w', key: (d) => costOf(d) || null }, { id: 'broker', text: 'Брокер', cls: 'l w', key: (d) => d.broker }, { id: 'sum', text: 'Сумма', key: dealSum }],
      row: (d) => h('tr', {}, td('l w', dateText(d.date)), name(h('b', {}, d.ticker), h('small', { class: 'n' }, `${d.op}, ${dateText(d.date)}`), h('small', { class: 'n' }, isTrade(d) ? `${qty(d.qty)} × ${price(d.price)}, ${d.broker}` : d.broker)), td('l w', d.op), td('w', isTrade(d) ? qty(d.qty) : ''), td('w', isTrade(d) ? price(d.price) : ''),
        td('w', costOf(d) ? usd(costOf(d)) : ''), td('l w', d.broker), td('', h('b', {}, usd(dealSum(d))), d.rate && h('small', {}, kzt(dealSum(d) * d.rate)))) }),
    found.length > state.shown ? h('p', { class: 'note' }, h('button', { type: 'button', class: 'btn', onclick: () => { state.shown += PAGE; draw(); } }, `Показать ещё (${found.length - state.shown})`)) : '');
  };
  draw();
  return [h('div', { class: 'filters' }, h('div', { class: 'find' }, h('input', { class: 'field', type: 'search', 'aria-label': 'Найти по тикеру', placeholder: 'Тикер', value: state.find, oninput: (e) => { state.find = e.target.value; state.shown = PAGE; draw(); } })),
    tabs([['all', 'Все'], [BUY, 'Покупки'], [SELL, 'Продажи'], [DIVIDEND, 'Дивиденды']], state.kind, (kind) => { state.kind = kind; state.shown = PAGE; redraw(); }, 'Вид операции'), brokerFilter(ctx)), place, h('p', { class: 'note' }, h('small', {}, 'Тенге посчитаны по курсу на дату сделки.'))];
}

const toGoal = (w) => (w.goal === null || w.price === null ? null : w.price / w.goal - 1);
export function watchScreen({ data, state, redraw, saveGoal, removeWatch }) {
  const row = (w) => {
    const signal = () => (w.goal === null ? ['цель не задана', 'pill'] : w.price === null ? ['нет цены', 'pill'] : w.price <= w.goal ? ['в зоне входа', 'pill ok'] : [`ещё ${num(toGoal(w) * 100, 1)}%`, 'pill']);
    const pills = [0, 1].map(() => h('span')), paint = () => pills.forEach((p) => { [p.textContent, p.className] = signal(); }), shown = () => (w.goal === null ? '' : String(w.goal).replace('.', ','));
    paint();
    const input = h('input', { class: 'field goal', inputmode: 'decimal', 'aria-label': `Целевая цена ${w.ticker}`, value: shown(), onchange: async () => {
      const goal = input.value.trim() === '' ? null : readNumber(input.value);
      if (Number.isNaN(goal) || goal === 0) { input.value = shown(); return; }
      input.disabled = true;
      if (await saveGoal(w, goal)) { w.goal = goal; paint(); }
      input.value = shown(); input.disabled = false;
    } });
    const line = h('tr', {}, name(h('b', {}, w.ticker), h('small', { class: 'w' }, w.name), h('span', { class: 'n' }, pills[0])), td('', w.price === null ? '—' : usd(w.price)), td('w', w.month === null ? '—' : pct(w.month)), td('w', w.fromMax === null ? '—' : pct(w.fromMax)), td('w', w.pe === null ? '—' : num(w.pe, 1)), td('', input), td('w', pills[1]),
      td('w del', h('button', { type: 'button', class: 'btn icon', 'aria-label': `Удалить ${w.ticker}`, title: 'Удалить', onclick: () => removeWatch(w) }, icon('trash'))));
    return swipeToDelete(line, () => removeWatch(w));
  };
  const card = sorted({ table: 'watch', state, redraw, empty: 'Список пуст. Нажмите «+», чтобы добавить бумагу.', start: { id: 'ticker', dir: 1 }, items: data.watch, row,
    cols: [{ id: 'ticker', text: 'Бумага', cls: 'l', key: (w) => w.ticker }, { id: 'price', text: 'Цена', key: (w) => w.price }, { id: 'month', text: 'За 30 дней', cls: 'w', key: (w) => w.month }, { id: 'max', text: 'От максимума', cls: 'w', key: (w) => w.fromMax }, { id: 'pe', text: 'P/E', cls: 'w', key: (w) => w.pe },
      { id: 'goal', text: 'Цель, $', key: (w) => w.goal }, { id: 'signal', text: 'Сигнал', cls: 'w', key: toGoal }] });
  card.classList.add('clip');
  card.querySelector('thead tr')?.append(h('td', { class: 'w' }));
  return [card, data.watch.length > 0 && h('p', { class: 'note n' }, h('small', {}, 'Чтобы удалить бумагу, проведите по строке влево.'))];
}
