// Точка входа: вход через Google (код из PFA), загрузка таблицы, переключение разделов.
import { createAuth } from '../js/auth.js';
import { createSessionStore } from '../js/session-store.js';
import { fetchAccountEmail } from '../js/google-account.js';
import { createSheets } from '../js/sheets.js';
import { parseTables } from '../js/tables.js';
import { summarize, toSerial, forBroker, brokersOf } from '../js/calc.js';
import { getSheetId, setSheetId, parseSheetLink } from '../js/store.js';
import { createSessionWatch } from './session-watch.js';
import { h, icon, logo } from './dom.js';
import { homeScreen } from './home.js';
import { portScreen, dealsScreen, watchScreen } from './lists.js';
import { openDealForm } from './deal-form.js';
import { openWatchForm } from './watch-form.js';
import { settingsScreen } from './settings.js';

const root = document.getElementById('app'), demo = document.documentElement.hasAttribute('data-demo') || new URLSearchParams(location.search).has('demo');
const SCREENS = { home: 'Главная', port: 'Портфель', deals: 'Сделки', watch: 'Наблюдение', settings: 'Настройки' };
const state = { range: 366, tab: 'open', kind: 'all', find: '', shown: 50, broker: 'all', sort: {} };
let data = null, sum = null, back = location.hash.slice(1) in { port: 1, deals: 1, watch: 1 } ? location.hash.slice(1) : 'home', message = null, loading = false, sheets = null, demoToday = null;
const auth = demo ? null : createAuth({ persist: createSessionStore() });
const pad = (n) => String(n).padStart(2, '0'), now = new Date();
const today = () => demoToday ?? toSerial(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
const screenOf = () => { const id = location.hash.slice(1); return Object.hasOwn(SCREENS, id) ? id : 'home'; };
/** Повторное нажатие на открытый раздел прокручивает его наверх. */
const go = (id) => {
  if (id !== screenOf()) location.hash = id;
  else scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};
/** Настройки открываются и закрываются одной кнопкой: закрытие возвращает в раздел, откуда пришли. */
const toggleSettings = () => go(screenOf() === 'settings' ? back : 'settings');
const signedIn = () => demo || auth.isSignedIn();

const notice = () => message && h('div', { class: `msg ${message.kind}${message.action ? ' bar' : ''}`, role: message.kind === 'bad' ? 'alert' : 'status' }, message.text, message.action && h('button', { type: 'button', class: 'btn', onclick: message.action.run }, message.action.text));
const say = (text, kind = 'ok', action = null) => { message = text ? { text, kind, action } : null; };

async function load() {
  if (loading) return;
  loading = true; render();
  try {
    data = parseTables(await sheets.load());
    sum = summarize(data, today());
    if (!brokersOf(data).includes(state.broker)) state.broker = 'all';
    if (message?.kind === 'bad') say(null);
  } catch (e) { say(e?.name === 'SheetsError' ? e.message : 'Не удалось прочитать таблицу. Обновите страницу.', 'bad'); }
  loading = false; render();
}

function connect() {
  const id = getSheetId();
  if (!id) { render(); return; }
  sheets = createSheets({ spreadsheetId: id, getAccessToken: auth.getAccessToken });
  load();
}

async function signIn() {
  say(null);
  try {
    await auth.signIn();
    fetchAccountEmail({ getAccessToken: auth.getAccessToken }).then((email) => email && auth.rememberAccount(email));
    if (data) load(); else connect();
  } catch (e) { say(e?.name === 'AuthError' ? e.message : 'Не удалось войти. Повторите ещё раз.', 'bad'); render(); }
}

const start = (title, text, ...rest) => h('div', { class: 'start' }, h('div', { class: 'card' }, logo(), h('h1', {}, title), h('p', { class: 'mut' }, text), ...rest));

function sheetForm() {
  const input = h('input', { class: 'field', autocomplete: 'off', placeholder: 'https://docs.google.com/spreadsheets/…' }), error = h('p', { class: 'err', role: 'alert' });
  return h('form', { novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    const id = parseSheetLink(input.value);
    if (!id) { error.textContent = 'Это не похоже на ссылку Google Таблицы.'; return; }
    setSheetId(id); data = sum = null; say(null); connect();
  } }, h('label', {}, 'Ссылка на таблицу', input), error, h('button', { type: 'submit', class: 'btn pri' }, 'Подключить'));
}

async function saveDeal(deal) {
  try {
    const row = await sheets.addDeal(deal);
    Object.assign(state, { kind: 'all', find: '', shown: 50, broker: 'all' }); delete state.sort.deals;
    say(`Записано: ${deal.op.toLowerCase()} ${deal.ticker}, строка ${row} в таблице.`);
    go('deals'); load();
    return null;
  } catch (e) { return e?.name === 'SheetsError' ? e.message : 'Не удалось записать сделку. Проверьте лист «Сделки», прежде чем повторять.'; }
}
async function saveGoal(item, goal) {
  try { await sheets.setGoal({ row: item.row, ticker: item.ticker, goal }); return true; } catch (e) { say(e?.name === 'SheetsError' ? e.message : 'Не удалось сохранить цель.', 'bad'); render(); return false; }
}

/** Цену новой бумаги Google считает несколько секунд: читаем таблицу ещё раз, если человек ничего не вводит. */
const reloadIf = (missing) => { if (data && missing()) setTimeout(() => { if (data && !document.querySelector('dialog') && !document.activeElement?.matches('input')) load(); }, 5000); };
async function saveWatch(item) {
  try {
    await sheets.addWatch(item);
    say(`${item.ticker} добавлен в наблюдение.`);
    load().then(() => reloadIf(() => data.watch.find((w) => w.ticker === item.ticker)?.price === null));
    return null;
  } catch (e) { return e?.name === 'SheetsError' ? e.message : 'Не удалось добавить бумагу. Проверьте лист «Наблюдение», прежде чем повторять.'; }
}
async function removeWatch(item) {
  try {
    const saved = await sheets.removeWatch(item), at = data.watch;
    data.watch = at.filter((w) => w !== item);
    say(`${item.ticker} удалён из наблюдения.`, 'ok', { text: 'Вернуть', run: async () => {
      say(null);
      try { await sheets.restoreWatch(saved); await load(); } catch (e) { say(e?.name === 'SheetsError' ? e.message : 'Не удалось вернуть бумагу. Добавьте тикер заново.', 'bad'); render(); }
    } });
  } catch (e) { say(e?.name === 'SheetsError' ? e.message : 'Не удалось удалить бумагу. Обновите страницу.', 'bad'); }
  render();
}

const applySettings = async (changes) => {
  try {
    await sheets.saveSettings(changes);
    say('Настройки сохранены.');
    load().then(() => { state.draft = null; render(); reloadIf(() => data.prices.quotes.get(data.settings.bench)?.price == null); });
    return null;
  } catch (e) { return e?.name === 'SheetsError' ? e.message : 'Не удалось сохранить. Проверьте лист «Настройки», прежде чем повторять.'; }
};

function render() {
  if (!demo && !getSheetId() && signedIn()) { root.replaceChildren(start('Подключить таблицу', 'Вставьте ссылку на свою таблицу. Она сохранится только в этом браузере.', notice(), sheetForm())); return; }
  if (!signedIn() && !data) {
    const busy = auth.getState().status === 'signing_in', again = auth.getState().status === 'expired';
    root.replaceChildren(start('Инвестиции', 'Сделки хранятся в вашей Google Таблице.', notice(), h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn pri', disabled: busy, onclick: signIn }, busy ? 'Жду ответа Google…' : again ? 'Продолжить' : 'Войти через Google'), h('a', { class: 'btn', href: '?demo' }, 'Посмотреть пример')))); return;
  }
  const id = screenOf(), part = data && state.broker !== 'all' ? summarize(forBroker(data, state.broker), today()) : sum, ctx = { data, whole: sum, sum: part, today: today(), state, redraw: render, go, saveGoal, removeWatch, demo, sheetId: getSheetId(), applySettings,
    changeSheet: () => { setSheetId(null); data = sum = sheets = null; say(null); render(); }, signOut: async () => { data = sum = sheets = null; say(null); await auth.signOut(); render(); } };
  const adding = id === 'watch' ? ['Добавить бумагу', 'Бумага', () => openWatchForm({ data, save: saveWatch })] : ['Новая сделка', 'Сделка', () => openDealForm({ data, sum, today: today(), save: saveDeal })];
  const body = !data ? [h('p', { class: 'empty', role: 'status' }, loading ? 'Загружаю таблицу…' : 'Данные не загружены.'), !loading && h('button', { type: 'button', class: 'btn', onclick: load }, 'Повторить')] : { home: homeScreen, port: portScreen, deals: dealsScreen, watch: watchScreen, settings: settingsScreen }[id](ctx);
  document.title = `${SCREENS[id]} · Инвестиции`;
  root.replaceChildren(h('div', { class: 'shell' },
    h('main', { class: 'main' },
      h('header', { class: 'head' }, id === 'settings' && h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Назад', onclick: toggleSettings }, icon('back')), h('span', { class: 'mini' }, logo()), h('h1', {}, SCREENS[id]), id !== 'settings' && h('button', { type: 'button', class: 'btn pri', 'aria-label': adding[0], disabled: !data || !signedIn(), onclick: adding[2] }, icon('plus'), h('span', { class: 'lbl' }, adding[1])),
        h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Обновить', disabled: loading || !signedIn(), onclick: load }, icon('refresh')), h('button', { type: 'button', class: `btn icon${id === 'settings' ? ' on' : ''}`, 'aria-label': 'Настройки', 'aria-pressed': String(id === 'settings'), onclick: toggleSettings }, icon('settings'))),
      !signedIn() && h('div', { class: 'msg warn bar' }, 'Вход истёк, данные на экране не обновляются.', h('button', { type: 'button', class: 'btn', onclick: signIn }, 'Продолжить')), notice(), body, demo && h('p', { class: 'note' }, h('small', {}, 'Пример: все сделки, суммы и цены выдуманы.'))),
    h('nav', { class: 'nav', 'aria-label': 'Разделы' }, h('div', { class: 'brand' }, logo(), 'Инвестиции'), ['home', 'port', 'deals', 'watch'].map((key) => h('button', { type: 'button', class: id === key ? 'on' : '', 'aria-label': SCREENS[key], 'aria-current': id === key ? 'page' : null, onclick: () => go(key) }, icon(key), h('span', {}, SCREENS[key]))))));
}

window.addEventListener('hashchange', () => { const id = screenOf(); if (id !== 'settings') { back = id; state.draft = null; } if (message?.kind === 'ok' && id !== 'deals') say(null); render(); scrollTo(0, 0); });
if (demo) {
  const { createDemoSheets, DEMO_TODAY } = await import('../js/demo.js');
  demoToday = toSerial(DEMO_TODAY); sheets = createDemoSheets(); load();
} else {
  let was = auth.isSignedIn();
  auth.subscribe((s) => { const is = s.status === 'signed_in'; if (is && !was && !data && getSheetId()) connect(); else render(); was = is; });
  createSessionWatch({ auth }).start();
  if (was) connect(); else render();
}
