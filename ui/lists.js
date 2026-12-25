// Портфель, сделки, наблюдение: таблицы. Колонки с классом w скрыты на телефоне, строки n видны только там.
import { h, usd, signed, pct, kzt, num, qty, price, tone, readNumber } from './dom.js';
import { dateText, tabs } from './home.js';
import { amountOf, costOf, riskOf, ACCOUNT_FEE, BUY, SELL, DIVIDEND } from '../js/calc.js';

const th = (text, cls) => h('th', { scope: 'col', class: cls }, text), td = (cls, ...c) => h('td', { class: cls }, ...c), name = (...c) => h('th', { scope: 'row', class: 'l' }, ...c);
const table = (heads, rows, empty) => h('div', { class: 'card' }, rows.length ? h('table', { class: 't' }, h('thead', {}, h('tr', {}, heads)), h('tbody', {}, rows)) : h('p', { class: 'empty' }, empty));

const openTable = (sum, rate) => table([th('Бумага', 'l'), th('Кол-во', 'w'), th('Средняя', 'w'), th('Сейчас', 'w'), th('Стоимость'), th('Прибыль'), th('Доля', 'w'), th('Где лежит', 'w')], sum.open.map((p) => h('tr', {},
  name(h('b', {}, p.ticker), h('small', { class: 'w' }, p.name), h('small', { class: 'n' }, `${qty(p.qty)} шт. по ${price(p.avg)}`)), td('w', qty(p.qty)), td('w', price(p.avg)), td('w', price(p.price)),
  td('', h('b', {}, usd(p.value)), rate && h('small', {}, kzt(p.value * rate))), td(tone(p.gain), h('b', {}, signed(p.gain)), h('span', {}, pct(p.gain / p.cost))), td('w', num(p.share * 100, 1) + '%'),
  td('w', [...p.brokers].filter(([, q]) => q > 1e-6).map(([b, q]) => `${b} ${qty(q)}`).join(', ')))), 'Открытых бумаг нет.');

const closedTable = (sum) => table([th('Бумага', 'l'), th('Срок', 'w'), th('Вход'), th('Выход'), th('Комиссии', 'w'), th('Дивиденды', 'w'), th('Итог')], sum.closed.map((p) => h('tr', {},
  name(h('b', {}, p.ticker), h('small', {}, p.partial ? 'продана частично' : `${p.days} дн.`)), td('w', `${dateText(p.first)} — ${dateText(p.exit)}`), td('', price(p.soldCost / p.soldQty)), td('', price(p.soldSum / p.soldQty)),
  td('w', usd(p.costs)), td('w', usd(p.dividends)), td(tone(p.net), h('b', {}, signed(p.net)), h('span', {}, pct(p.pct))))), 'Продаж ещё не было.');

function riskTable(data, sum) {
  const { dates, series } = data.prices, list = [...sum.open.map((p) => p.ticker), data.settings.bench], move = (v, cls = '') => td(v === null ? cls : `${cls} ${tone(v)}`, v === null ? '—' : pct(v));
  return table([th('Бумага', 'l'), th('Неделя'), th('Месяц'), th('3 месяца'), th('Волатильность', 'w'), th('Просадка', 'w'), th('Риск', 'w')], [...new Set(list)].flatMap((t) => {
    const r = riskOf(series.get(t), dates);
    return r ? [h('tr', {}, name(h('b', {}, t), h('small', { class: 'n' }, `риск ${r.level}`)), move(r.week), move(r.month), move(r.quarter), td('w', r.vol === null ? '—' : num(r.vol * 100, 0) + '%'), td('w', r.drawdown < -0.0005 ? '−' + num(r.drawdown * 100, 1) + '%' : '0%'), td('w', r.level))] : [];
  }), 'Нет истории цен для расчёта риска.');
}

export function portScreen({ data, sum, state, redraw }) {
  const pick = tabs([['open', 'Открытые'], ['closed', 'Закрытые'], ['risk', 'Риск']], state.tab, (tab) => { state.tab = tab; redraw(); }, 'Вид портфеля');
  const note = state.tab === 'risk' ? 'Волатильность за полгода, в пересчёте на год. Просадка от самой высокой цены за год.' : state.tab === 'closed' ? 'Итог с учётом комиссий, налогов и дивидендов бумаги.' : null;
  return [h('div', { class: 'gap' }, pick), state.tab === 'open' ? openTable(sum, data.settings.rate) : state.tab === 'closed' ? closedTable(sum) : riskTable(data, sum), note && h('p', { class: 'note' }, h('small', {}, note))];
}

export function dealsScreen({ data, state, redraw }) {
  const place = h('div'), PAGE = 50;
  const draw = () => {
    const found = [...data.deals].sort((a, b) => b.date - a.date || b.row - a.row).filter((d) => (state.kind === 'all' || d.op === state.kind) && d.ticker.includes(state.find.trim().toUpperCase())), shown = found.slice(0, state.shown);
    place.replaceChildren(table([th('Дата', 'l w'), th('Бумага', 'l'), th('Операция', 'l w'), th('Кол-во', 'w'), th('Цена', 'w'), th('Комиссия', 'w'), th('Брокер', 'l w'), th('Сумма')], shown.map((d) => {
      const trade = d.op === BUY || d.op === SELL, sum = d.op === ACCOUNT_FEE ? -costOf(d) : amountOf(d);
      return h('tr', {}, td('l w', dateText(d.date)), name(h('b', {}, d.ticker), h('small', { class: 'n' }, `${d.op}, ${dateText(d.date)}`), h('small', { class: 'n' }, trade ? `${qty(d.qty)} × ${price(d.price)}, ${d.broker}` : d.broker)), td('l w', d.op), td('w', trade ? qty(d.qty) : ''), td('w', trade ? price(d.price) : ''),
        td('w', costOf(d) ? usd(costOf(d)) : ''), td('l w', d.broker), td('', h('b', {}, usd(sum)), d.rate && h('small', {}, kzt(sum * d.rate))));
    }), 'Таких сделок нет. Измените тикер или вид операции.'),
    found.length > shown.length ? h('p', { class: 'note' }, h('button', { type: 'button', class: 'btn', onclick: () => { state.shown += PAGE; draw(); } }, `Показать ещё (${found.length - shown.length})`)) : '');
  };
  draw();
  return [h('div', { class: 'gap', style: { display: 'flex', 'flex-wrap': 'wrap', gap: '10px' } }, h('div', { class: 'find' }, h('input', { class: 'field', type: 'search', 'aria-label': 'Найти по тикеру', placeholder: 'Тикер', value: state.find, oninput: (e) => { state.find = e.target.value; state.shown = PAGE; draw(); } })),
    tabs([['all', 'Все'], [BUY, 'Покупки'], [SELL, 'Продажи'], [DIVIDEND, 'Дивиденды']], state.kind, (kind) => { state.kind = kind; state.shown = PAGE; redraw(); }, 'Вид операции')), place, h('p', { class: 'note' }, h('small', {}, 'Тенге посчитаны по курсу на дату сделки.'))];
}

export function watchScreen({ data, saveGoal }) {
  return [table([th('Бумага', 'l'), th('Цена'), th('За 30 дней', 'w'), th('От максимума', 'w'), th('P/E', 'w'), th('Цель, $'), th('Сигнал', 'w')], data.watch.map((w) => {
    const signal = () => (w.goal === null ? ['цель не задана', 'pill'] : w.price === null ? ['нет цены', 'pill'] : w.price <= w.goal ? ['в зоне входа', 'pill ok'] : [`ещё ${num((w.price / w.goal - 1) * 100, 1)}%`, 'pill']);
    const pills = [0, 1].map(() => h('span')), paint = () => pills.forEach((p) => { [p.textContent, p.className] = signal(); }), shown = () => (w.goal === null ? '' : String(w.goal).replace('.', ','));
    paint();
    const input = h('input', { class: 'field goal', inputmode: 'decimal', 'aria-label': `Целевая цена ${w.ticker}`, value: shown(), onchange: async () => {
      const goal = input.value.trim() === '' ? null : readNumber(input.value);
      if (Number.isNaN(goal) || goal === 0) { input.value = shown(); return; }
      input.disabled = true;
      if (await saveGoal(w, goal)) { w.goal = goal; paint(); }
      input.value = shown(); input.disabled = false;
    } });
    return h('tr', {}, name(h('b', {}, w.ticker), h('small', { class: 'w' }, w.name), h('span', { class: 'n' }, pills[0])), td('', w.price === null ? '—' : usd(w.price)), td('w', w.month === null ? '—' : pct(w.month)), td('w', w.fromMax === null ? '—' : pct(w.fromMax)), td('w', w.pe === null ? '—' : num(w.pe, 1)), td('', input), td('w', pills[1]));
  }), 'Список пуст. Добавьте тикеры на лист «Наблюдение» в таблице.')];
}
