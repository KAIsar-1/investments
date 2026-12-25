// Настройки: бенчмарк, лимит и наличные пишутся в таблицу, тема остаётся в браузере.
import { h, num, readNumber } from './dom.js';
import { tabs } from './home.js';
import { getTheme, setTheme } from '../js/store.js';

const plain = (v) => String(Number(v.toFixed(4))).replace('.', ',');
const initial = (s) => ({ bench: s.bench, limit: plain(s.limit * 100), ...Object.fromEntries(s.cash.map((c) => [`cash${c.row}`, plain(c.now)])) });

/** Сравнивает форму с настройками. Возвращает { changes } только с изменёнными полями или { error }. */
export function checkSettings(form, settings) {
  const was = initial(settings), changes = {}, changed = (key) => form[key].trim() !== was[key];
  if (changed('bench')) {
    const bench = form.bench.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9._:-]{0,19}$/.test(bench)) return { error: 'Укажите тикер для сравнения латинскими буквами, например SPY.' };
    if (bench !== was.bench) changes.bench = bench;
  }
  if (changed('limit')) {
    const limit = readNumber(form.limit.replace('%', ''));
    if (!(limit > 0 && limit <= 100)) return { error: 'Лимит должен быть от 1 до 100%.' };
    changes.limit = Number((limit / 100).toFixed(6));
  }
  const cash = settings.cash.filter((c) => changed(`cash${c.row}`)).map((c) => ({ row: c.row, broker: c.broker, now: readNumber(form[`cash${c.row}`].replace('$', '')) }));
  const bad = cash.find((c) => Number.isNaN(c.now));
  if (bad) return { error: `Проверьте наличные ${bad.broker}: нужно число, например 120,50.` };
  if (cash.length) changes.cash = cash;
  return { changes };
}

export function settingsScreen({ data, state, redraw, demo, sheetId, applySettings, changeSheet, signOut }) {
  const s = data.settings, form = state.draft ??= initial(s), row = (k, v) => h('div', { class: 'row' }, h('span', { class: 'mut' }, k), h('b', {}, v));
  const error = h('p', { class: 'err', role: 'alert' }), submit = h('button', { type: 'submit', class: 'btn pri' }, 'Сохранить');
  const field = (label, note, key, props) => h('label', {}, h('span', {}, label, h('small', {}, note)), h('input', { class: 'field', autocomplete: 'off', value: form[key], oninput: (e) => { form[key] = e.target.value; error.textContent = ''; }, ...props }));
  const edit = h('form', { class: 'card set', novalidate: true, style: { 'max-width': '640px' }, onsubmit: async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    const { changes, error: text } = checkSettings(form, s);
    if (text) { error.textContent = text; return; }
    if (!Object.keys(changes).length) { error.textContent = 'Вы ничего не изменили.'; return; }
    submit.disabled = true; submit.textContent = 'Сохраняю…'; state.draft = null;
    const problem = await applySettings(changes);
    if (problem) { state.draft = form; submit.disabled = false; submit.textContent = 'Сохранить'; error.textContent = problem; }
  } }, h('h2', {}, 'Портфель'),
  field('Сравнивать с', 'тикер фонда, например SPY или QQQ', 'bench', { autocapitalize: 'characters', spellcheck: 'false' }), field('Лимит на одну бумагу, %', 'выше него на главной будет подсказка', 'limit', { inputmode: 'decimal' }),
  s.cash.map((c) => field(`Наличные ${c.broker}, $`, 'сколько на счёте сейчас', `cash${c.row}`, { inputmode: 'decimal' })), error, h('div', { class: 'acts-r' }, submit));
  return [edit, h('div', { class: 'card mt', style: { 'max-width': '640px' } },
    h('div', { class: 'row theme' }, h('span', { class: 'mut' }, 'Тема'), tabs([['system', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']], getTheme(), (t) => { setTheme(t); redraw(); }, 'Тема')),
    row('Курс USD/KZT', s.rate ? num(s.rate) + ' ₸' : '—'), row('Google Таблица', demo ? 'Пример' : h('a', { href: `https://docs.google.com/spreadsheets/d/${sheetId}/edit`, target: '_blank', rel: 'noopener noreferrer' }, 'Открыть'))),
  h('p', { class: 'note' }, h('small', {}, 'Дальше наличные меняются сами с каждой новой сделкой.')),
  !demo && h('div', { class: 'acts-r', style: { 'justify-content': 'flex-start', 'flex-wrap': 'wrap', 'margin-top': '14px' } }, h('button', { type: 'button', class: 'btn', onclick: changeSheet }, 'Сменить таблицу'), h('button', { type: 'button', class: 'btn', onclick: signOut }, 'Выйти')),
  !demo && h('p', { class: 'note' }, h('small', {}, 'Вход общий с PFA: «Выйти» закончит сеанс на обоих сайтах.'))];
}
