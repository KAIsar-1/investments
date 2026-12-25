// Точка входа: вход через Google (код из PFA), загрузка таблицы, переключение разделов.
import { createAuth } from '../js/auth.js';
import { createSessionStore } from '../js/session-store.js';
import { fetchAccountEmail } from '../js/google-account.js';
import { createSheets } from '../js/sheets.js';
import { parseTables } from '../js/tables.js';
import { summarize, toSerial } from '../js/calc.js';
import { getSheetId, setSheetId, parseSheetLink, getTheme, setTheme } from '../js/store.js';
import { createSessionWatch } from './session-watch.js';
import { h, icon, logo, usd, num } from './dom.js';
import { homeScreen, tabs } from './home.js';
import { portScreen, dealsScreen, watchScreen } from './lists.js';
import { openDealForm } from './deal-form.js';

const root = document.getElementById('app'), demo = document.documentElement.hasAttribute('data-demo') || new URLSearchParams(location.search).has('demo');
const SCREENS = { home: 'Главная', port: 'Портфель', deals: 'Сделки', watch: 'Наблюдение', settings: 'Настройки' };
const state = { range: 366, tab: 'open', kind: 'all', find: '', shown: 50 };
let data = null, sum = null, message = null, loading = false, sheets = null, demoToday = null;
const auth = demo ? null : createAuth({ persist: createSessionStore() });
const pad = (n) => String(n).padStart(2, '0'), now = new Date();
const today = () => demoToday ?? toSerial(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
const screenOf = () => { const id = location.hash.slice(1); return Object.hasOwn(SCREENS, id) ? id : 'home'; };
const go = (id) => { location.hash = id; };
const signedIn = () => demo || auth.isSignedIn();

const notice = () => message && h('div', { class: `msg ${message.kind}`, role: message.kind === 'bad' ? 'alert' : 'status' }, message.text);
const say = (text, kind = 'ok') => { message = text ? { text, kind } : null; };

async function load() {
  if (loading) return;
  loading = true; render();
  try {
    data = parseTables(await sheets.load());
    sum = summarize(data, today());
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
    Object.assign(state, { kind: 'all', find: '', shown: 50 });
    say(`Записано: ${deal.op.toLowerCase()} ${deal.ticker}, строка ${row} в таблице.`);
    go('deals'); load();
    return null;
  } catch (e) { return e?.name === 'SheetsError' ? e.message : 'Не удалось записать сделку. Проверьте лист «Сделки», прежде чем повторять.'; }
}
async function saveGoal(item, goal) {
  try { await sheets.setGoal({ row: item.row, ticker: item.ticker, goal }); return true; } catch (e) { say(e?.name === 'SheetsError' ? e.message : 'Не удалось сохранить цель.', 'bad'); render(); return false; }
}

function settingsScreen() {
  const s = data.settings, row = (k, v) => h('div', { class: 'row' }, h('span', { class: 'mut' }, k), h('b', {}, v));
  return [h('div', { class: 'card', style: { 'max-width': '640px' } },
    row('Google Таблица', demo ? 'Пример' : h('a', { href: `https://docs.google.com/spreadsheets/d/${getSheetId()}/edit`, target: '_blank', rel: 'noopener noreferrer' }, 'Открыть')), row('Курс USD/KZT', s.rate ? num(s.rate) + ' ₸' : '—'), row('Сравнивать с', s.bench), row('Лимит на одну бумагу', num(s.limit * 100, 0) + '%'), s.cash.map((c) => row(`Наличные, ${c.broker}`, usd(c.now))),
    h('div', { class: 'row theme' }, h('span', { class: 'mut' }, 'Тема'), tabs([['system', 'Как в системе'], ['light', 'Светлая'], ['dark', 'Тёмная']], getTheme(), (t) => { setTheme(t); render(); }, 'Тема'))),
  h('p', { class: 'note gap' }, h('small', {}, 'Бенчмарк, лимит и остатки меняются на листе «Настройки» в таблице.')),
  !demo && h('div', { class: 'acts-r', style: { 'justify-content': 'flex-start', 'flex-wrap': 'wrap' } }, h('button', { type: 'button', class: 'btn', onclick: () => { setSheetId(null); data = sum = sheets = null; say(null); render(); } }, 'Сменить таблицу'),
    h('button', { type: 'button', class: 'btn', onclick: async () => { data = sum = sheets = null; say(null); await auth.signOut(); render(); } }, 'Выйти')),
  !demo && h('p', { class: 'note' }, h('small', {}, 'Вход общий с PFA: «Выйти» закончит сеанс на обоих сайтах.'))];
}

function render() {
  if (!demo && !getSheetId() && signedIn()) { root.replaceChildren(start('Подключить таблицу', 'Вставьте ссылку на свою таблицу. Она сохранится только в этом браузере.', notice(), sheetForm())); return; }
  if (!signedIn() && !data) {
    const busy = auth.getState().status === 'signing_in', again = auth.getState().status === 'expired';
    root.replaceChildren(start('Инвестиции', 'Сделки хранятся в вашей Google Таблице.', notice(), h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn pri', disabled: busy, onclick: signIn }, busy ? 'Жду ответа Google…' : again ? 'Продолжить' : 'Войти через Google'), h('a', { class: 'btn', href: '?demo' }, 'Посмотреть пример')))); return;
  }
  const id = screenOf(), ctx = { data, sum, state, redraw: render, go, saveGoal };
  const body = !data ? [h('p', { class: 'empty', role: 'status' }, loading ? 'Загружаю таблицу…' : 'Данные не загружены.'), !loading && h('button', { type: 'button', class: 'btn', onclick: load }, 'Повторить')] : { home: homeScreen, port: portScreen, deals: dealsScreen, watch: watchScreen, settings: settingsScreen }[id](ctx);
  document.title = `${SCREENS[id]} · Инвестиции`;
  root.replaceChildren(h('div', { class: 'shell' },
    h('main', { class: 'main' },
      h('header', { class: 'head' }, h('h1', {}, SCREENS[id]), h('button', { type: 'button', class: 'btn pri', 'aria-label': 'Новая сделка', disabled: !data || !signedIn(), onclick: () => openDealForm({ data, sum, today: today(), save: saveDeal }) }, icon('plus'), h('span', { class: 'lbl' }, 'Сделка')),
        h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Обновить', disabled: loading || !signedIn(), onclick: load }, icon('refresh')), h('button', { type: 'button', class: 'btn icon', 'aria-label': 'Настройки', onclick: () => go('settings') }, icon('settings'))),
      !signedIn() && h('div', { class: 'msg warn bar' }, 'Вход истёк, данные на экране не обновляются.', h('button', { type: 'button', class: 'btn', onclick: signIn }, 'Продолжить')), notice(), body, demo && h('p', { class: 'note' }, h('small', {}, 'Пример: все сделки, суммы и цены выдуманы.'))),
    h('nav', { class: 'nav', 'aria-label': 'Разделы' }, h('div', { class: 'brand' }, logo(), 'Инвестиции'), ['home', 'port', 'deals', 'watch'].map((key) => h('button', { type: 'button', class: id === key ? 'on' : '', 'aria-current': id === key ? 'page' : null, onclick: () => go(key) }, icon(key), SCREENS[key])))));
}

window.addEventListener('hashchange', () => { if (message?.kind === 'ok' && screenOf() !== 'deals') say(null); render(); scrollTo(0, 0); });
if (demo) {
  const { createDemoSheets, DEMO_TODAY } = await import('../js/demo.js');
  demoToday = toSerial(DEMO_TODAY); sheets = createDemoSheets(); load();
} else {
  let was = auth.isSignedIn();
  auth.subscribe((s) => { const is = s.status === 'signed_in'; if (is && !was && !data && getSheetId()) connect(); else render(); was = is; });
  createSessionWatch({ auth }).start();
  if (was) connect(); else render();
}
