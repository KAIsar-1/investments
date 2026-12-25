// Окно «Новая бумага» для списка наблюдения.
import { h, icon, readNumber } from './dom.js';

/** Возвращает { item } или { error }. */
export function checkWatch(form, watch) {
  const ticker = form.ticker.trim().toUpperCase(), goal = form.goal.trim() === '' ? null : readNumber(form.goal);
  if (!/^[A-Z0-9][A-Z0-9._:-]{0,19}$/.test(ticker)) return { error: 'Укажите тикер латинскими буквами, например NVDA.' };
  if (watch.some((w) => w.ticker === ticker)) return { error: `${ticker} уже есть в списке.` };
  if (goal !== null && !(goal > 0)) return { error: 'Цель должна быть больше нуля.' };
  return { item: { ticker, goal } };
}

export function openWatchForm({ data, save }) {
  let busy = false;
  const error = h('p', { class: 'err', role: 'alert' }), clear = () => { error.textContent = ''; }, submit = h('button', { type: 'submit', class: 'btn pri' }, 'Добавить'), shut = () => busy || dialog.close();
  const ticker = h('input', { class: 'field', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'NVDA', oninput: clear }), goal = h('input', { class: 'field', autocomplete: 'off', inputmode: 'decimal', placeholder: 'можно позже', oninput: clear });
  const dialog = h('dialog', { 'aria-label': 'Добавить в наблюдение', oncancel: (e) => { if (busy) e.preventDefault(); }, onclose: () => dialog.remove() }, h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    if (busy) return;
    const { item, error: text } = checkWatch({ ticker: ticker.value, goal: goal.value }, data.watch);
    if (text) { error.textContent = text; return; }
    busy = submit.disabled = true; submit.textContent = 'Добавляю…';
    const problem = await save(item);
    busy = submit.disabled = false; submit.textContent = 'Добавить';
    if (problem) error.textContent = problem; else dialog.close();
  } }, h('div', { class: 'bar gap' }, h('h2', {}, 'Добавить в наблюдение'), h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Закрыть', onclick: shut }, icon('close'))),
  h('div', { class: 'fields' }, h('label', {}, 'Тикер', ticker), h('label', {}, 'Целевая цена, $', goal)), error, h('div', { class: 'acts-r' }, h('button', { type: 'button', class: 'btn', onclick: shut }, 'Отмена'), submit)));
  document.body.append(dialog);
  dialog.showModal();
}
