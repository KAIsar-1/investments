// Окно «Новая сделка»: проверяет ввод и показывает итог до записи.
import { h, icon, usd, kzt, qty, price, readNumber } from './dom.js';
import { tabs } from './home.js';
import { BUY, SELL, DIVIDEND, inOrder, toSerial, toIso } from '../js/calc.js';

/** Сколько бумаг было у брокера к концу дня date. */
export const heldAt = (deals, ticker, broker, date) => inOrder(deals).filter((d) => d.ticker === ticker && d.broker === broker && d.date <= date).reduce((s, d) => s + (d.op === BUY ? d.qty : d.op === SELL ? -d.qty : 0), 0);

/** Возвращает { deal } или { error }. */
export function checkDeal(form, deals, today) {
  const ticker = form.ticker.trim().toUpperCase(), trade = form.op !== DIVIDEND, count = trade ? readNumber(form.qty) : 0, cost = readNumber(form.price), fee = form.fee.trim() === '' ? 0 : readNumber(form.fee);
  if (!/^[A-Z][A-Z0-9._]{0,11}$/.test(ticker)) return { error: 'Укажите тикер латинскими буквами, например NVDA.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return { error: 'Укажите дату.' };
  const date = toSerial(form.date);
  if (date > today) return { error: 'Дата ещё не наступила.' };
  if (date < toSerial('2000-01-01')) return { error: 'Проверьте год в дате.' };
  if (trade && !(count > 0)) return { error: 'Количество должно быть больше нуля.' };
  if (!(cost > 0)) return { error: trade ? 'Цена должна быть больше нуля.' : 'Сумма должна быть больше нуля.' };
  if (Number.isNaN(fee)) return { error: 'Проверьте комиссию.' };
  if (form.op === SELL) {
    const held = Math.min(heldAt(deals, ticker, form.broker, date), heldAt(deals, ticker, form.broker, Infinity));
    if (count > held + 1e-6) return { error: `Столько нет: у ${form.broker} ${qty(Math.max(held, 0))} шт. ${ticker}.` };
  }
  return { deal: { date: form.date, ticker, op: form.op, qty: count, price: cost, fee, broker: form.broker } };
}

export function openDealForm({ data, sum, today, save }) {
  const brokers = [...new Set([...data.settings.cash.map((c) => c.broker), ...data.deals.map((d) => d.broker)])].filter(Boolean), form = { op: BUY, ticker: '', date: toIso(today), qty: '', price: '', fee: '', broker: brokers[0] ?? '' };
  let busy = false;
  const field = (label, key, props = {}) => { const input = h('input', { class: 'field', value: form[key], autocomplete: 'off', oninput: (e) => { form[key] = e.target.value; error.textContent = ''; totals(); }, ...props }); return h('label', {}, label, input); };
  const error = h('p', { class: 'err', role: 'alert' }), box = h('div', { class: 'calc' }), place = h('div'), submit = h('button', { type: 'submit', class: 'btn pri' }, 'Записать'), line = (a, b, small) => h('div', {}, h(small ? 'small' : 'span', {}, a), h(small ? 'small' : 'strong', {}, b));

  function totals() {
    const trade = form.op !== DIVIDEND, q = readNumber(form.qty), p = readNumber(form.price), fee = readNumber(form.fee) || 0, base = trade ? q * p : p, total = form.op === BUY ? base + fee : base - fee, ok = Number.isFinite(total), { rate } = data.settings;
    const had = sum.open.find((x) => x.ticker === form.ticker.trim().toUpperCase()), rows = [line(form.op === BUY ? 'Спишется' : 'Поступит', ok ? usd(total) : '—')];
    if (rate) rows.push(line(`В тенге по курсу ${rate.toLocaleString('ru-RU', { maximumFractionDigits: 2 })}`, ok ? kzt(total * rate) : '—', true));
    if (trade && ok) rows.push(form.op === BUY ? line('Средняя цена станет', price(((had?.cost ?? 0) + q * p) / ((had?.qty ?? 0) + q)), true) : line('Останется', `${qty(Math.max((had?.qty ?? 0) - q, 0))} шт.`, true));
    box.replaceChildren(...rows);
  }
  function draw() {
    const trade = form.op !== DIVIDEND, kinds = tabs([[BUY, BUY], [SELL, SELL], [DIVIDEND, DIVIDEND]], form.op, (op) => { form.op = op; error.textContent = ''; draw(); }, 'Вид операции');
    kinds.classList.add('fill');
    place.replaceChildren(kinds, h('div', { class: 'fields' }, field('Тикер', 'ticker', { autocapitalize: 'characters', spellcheck: 'false' }), field('Дата', 'date', { type: 'date', max: toIso(today) }), trade && field('Количество', 'qty', { inputmode: 'decimal' }), field(trade ? 'Цена, $' : 'Сумма, $', 'price', { inputmode: 'decimal' }),
      field('Комиссия, $', 'fee', { inputmode: 'decimal', placeholder: '0' }), h('label', {}, 'Брокер', h('select', { class: 'field', onchange: (e) => { form.broker = e.target.value; error.textContent = ''; } }, brokers.map((b) => h('option', { value: b, selected: b === form.broker }, b))))));
    totals();
  }
  const dialog = h('dialog', { 'aria-label': 'Новая сделка', oncancel: (e) => { if (busy) e.preventDefault(); }, onclose: () => dialog.remove() }, h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    if (busy) return;
    const { deal, error: text } = checkDeal(form, data.deals, today);
    if (text) { error.textContent = text; return; }
    busy = submit.disabled = true; submit.textContent = 'Записываю…';
    const problem = await save(deal);
    busy = submit.disabled = false; submit.textContent = 'Записать';
    if (problem) error.textContent = problem; else dialog.close();
  } }, h('div', { class: 'bar gap' }, h('h2', {}, 'Новая сделка'), h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Закрыть', onclick: () => busy || dialog.close() }, icon('close'))), place, box, error, h('div', { class: 'acts-r' }, h('button', { type: 'button', class: 'btn', onclick: () => busy || dialog.close() }, 'Отмена'), submit)));
  draw();
  document.body.append(dialog);
  dialog.showModal();
}
