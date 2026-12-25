import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPositions, buildHistory, monthlyReturns, priceSeries, summarize, xirr, toSerial, toIso, forBroker, brokersOf } from '../js/calc.js';
import { parseTables } from '../js/tables.js';
import { createSheets, dealCells } from '../js/sheets.js';
import { createDemoSheets } from '../js/demo.js';
import { checkDeal } from '../ui/deal-form.js';
import { split } from '../ui/home.js';
import { compare } from '../ui/lists.js';
import { checkWatch } from '../ui/watch-form.js';
import { checkSettings } from '../ui/settings.js';
import { readNumber } from '../ui/dom.js';
import { parseSheetLink } from '../js/store.js';

let row = 4;
const D = (date, ticker, op, qty, price, fee = 0, broker = 'A') => ({ row: row++, date: toSerial(date), ticker, op, qty, price, fee, tax: 0, broker });
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const prices = (dates, map) => ({ dates: dates.map(toSerial), quotes: new Map(), series: new Map(Object.entries(map)) });

test('средняя цена и прибыль продажи', () => {
  const p = buildPositions([D('2026-01-03', 'X', 'Продажа', 1, 40), D('2026-01-01', 'X', 'Покупка', 1, 10), D('2026-01-02', 'X', 'Покупка', 1, 20)]).get('X');
  near(p.realized, 25); near(p.avg, 15); near(p.qty, 1);
});
test('покупка и продажа в один день не уводят остаток в минус', () => {
  const p = buildPositions([D('2026-01-01', 'X', 'Продажа', 2, 11), D('2026-01-01', 'X', 'Покупка', 2, 10)]).get('X');
  assert.equal(p.oversold, false); near(p.realized, 2);
});
test('пополнение не считается доходностью', () => {
  const deals = [D('2026-01-02', 'X', 'Покупка', 1, 100), D('2026-01-09', 'X', 'Покупка', 9, 100)];
  const h = buildHistory(deals, prices(['2026-01-02', '2026-01-09', '2026-01-31'], { X: [100, 100, 110], SPY: [10, 10, 11] }), 'SPY');
  near(monthlyReturns(h.points)[0].months[0], 0.1); near(h.points.at(-1).value, 1100); near(h.points.at(-1).bench, 1100);
});
test('дробление акций: история приводится к ценам сделок', () => {
  const s = priceSeries('X', [D('2026-01-02', 'X', 'Покупка', 1, 300)], prices(['2026-01-02', '2026-01-09'], { X: [100, 110] }));
  assert.equal(s.factor, 3); near(s.values[1], 330);
});
test('бумага без истории: прямая между сделками', () => {
  const s = priceSeries('K', [D('2026-01-01', 'K', 'Покупка', 1, 10), D('2026-01-11', 'K', 'Продажа', 1, 20)], prices(['2026-01-01', '2026-01-06', '2026-01-11'], {}));
  assert.deepEqual(s.values, [10, 15, 20]); assert.equal(s.estimated, true);
});
test('годовая доходность', () => near(xirr([D('2025-01-01', 'X', 'Покупка', 1, 100)], 110, toSerial('2026-01-01')), 0.1, 1e-6));
test('даты туда и обратно', () => { assert.equal(toSerial('2026-10-14'), 46309); assert.equal(toIso(46309), '2026-10-14'); });
test('пример: итог равен сумме частей', async () => {
  const data = parseTables(await createDemoSheets().load()), s = summarize(data, toSerial('2026-12-25'));
  assert.deepEqual(data.problems, []);
  near(s.total, s.parts.gain + s.parts.realized + s.parts.dividends - s.parts.costs); near(s.open.reduce((a, p) => a + p.share, 0), 1);
  near(s.history.points.at(-1).value, s.value, 0.01);
});
test('плохая строка попадает в список, а не в расчёт', () => {
  const data = parseTables({ deals: [[46309, 'X', 'Покупка', '', 5], [46309, 'x', 'Покупка', 1, 5]], settings: [['', 460]], prices: [] });
  assert.deepEqual(data.problems, [4]); assert.equal(data.deals[0].ticker, 'X');
});
test('проверка формы', () => {
  const deals = [D('2026-01-05', 'NVDA', 'Покупка', 1, 100)], form = { op: 'Продажа', ticker: 'nvda', date: '2026-01-06', qty: '1', price: '120,5', fee: '', broker: 'A' }, today = toSerial('2026-02-01');
  assert.equal(checkDeal(form, deals, today).deal.price, 120.5);
  assert.match(checkDeal({ ...form, qty: '2' }, deals, today).error, /Столько нет/);
  assert.match(checkDeal({ ...form, broker: 'B' }, deals, today).error, /Столько нет/);
  assert.match(checkDeal({ ...form, date: '2026-01-04' }, deals, today).error, /Столько нет/);
  assert.match(checkDeal({ ...form, date: '2026-03-01' }, deals, today).error, /не наступила/);
  assert.match(checkDeal({ ...form, price: '12a' }, deals, today).error, /Цена/);
});
test('числа и ссылки', () => {
  assert.equal(readNumber('1 200,50'), 1200.5); assert.ok(Number.isNaN(readNumber('1,2,3'))); assert.ok(Number.isNaN(readNumber('')));
  const id = 'a'.repeat(44); assert.equal(parseSheetLink(`https://docs.google.com/spreadsheets/d/${id}/edit?gid=1#gid=1`), id); assert.equal(parseSheetLink('https://example.com/' + id), null);
});
test('плитки заполняют всю карту', () => near(split([{ value: 5 }, { value: 3 }, { value: 2 }, { value: 1 }]).reduce((s, t) => s + t.w * t.h, 0), 1e4, 1e-6));

function fakeGoogle(rows) {
  const log = [];
  return { log, fetchImpl: async (url, { method, body }) => {
    log.push({ url: decodeURIComponent(url), method });
    if (method === 'POST') { for (const { range, values } of JSON.parse(body).data) { const [, col, r] = range.match(/!([A-Z])(\d+)/); rows[r - 4] ??= []; values[0].forEach((v, i) => { rows[r - 4][col.charCodeAt(0) - 65 + i] = v; }); } return { ok: true, json: async () => ({}) }; }
    const range = new URL(url).searchParams.get('ranges'), at = range.match(/A(\d+):G(\d+)/);
    return { ok: true, json: async () => ({ valueRanges: [{ values: rows.slice(at[1] - 4, at[2] - 3).map((r) => (r ?? []).slice(0, 7)) }] }) };
  } };
}
test('сделка пишется в первую свободную строку и не трогает формулы', async () => {
  const rows = [[1, 'A', 'Покупка', 1, 1, 0, 0], [2, 'B', 'Покупка', 1, 1, 0, 0]], g = fakeGoogle(rows);
  const n = await createSheets({ spreadsheetId: 'x', getAccessToken: () => 't', fetchImpl: g.fetchImpl }).addDeal({ date: '2026-12-25', ticker: 'NVDA', op: 'Покупка', qty: 1, price: 180, fee: 0.4, broker: 'Freedom' });
  assert.equal(n, 6); assert.equal(rows[2][1], 'NVDA'); assert.equal(rows[2][9], 'Freedom'); assert.equal(rows[2][7], undefined); assert.equal(rows[0][1], 'A');
  assert.equal(dealCells({ date: '2026-12-25', ticker: 'X', op: 'Дивиденд', qty: 0, price: 1, fee: 0, broker: 'A' })[0][3], '');
});
test('без входа запроса нет', async () => {
  await assert.rejects(createSheets({ spreadsheetId: 'x', getAccessToken: () => null, fetchImpl: () => assert.fail('запрос ушёл') }).load(), { code: 'AUTH' });
});
test('прибыль брокеров в сумме равна общей', async () => {
  const data = parseTables(await createDemoSheets().load()), today = toSerial('2026-12-25'), parts = brokersOf(data).map((b) => summarize(forBroker(data, b), today)), all = summarize(data, today);
  assert.deepEqual(brokersOf(data), ['Freedom', 'Paidax']);
  near(parts.reduce((s, p) => s + p.total, 0), all.total, 1e-6); near(parts.reduce((s, p) => s + p.assets, 0), all.assets, 1e-6);
});
test('сортировка: пустые значения всегда внизу', () => {
  assert.deepEqual([2, null, 3, 1].sort((a, b) => compare(a, b, 1)), [1, 2, 3, null]);
  assert.deepEqual([2, null, 3, 1].sort((a, b) => compare(a, b, -1)), [3, 2, 1, null]);
});
test('проверка наблюдения и настроек', () => {
  assert.deepEqual(checkWatch({ ticker: ' ko ', goal: '60,5' }, []), { item: { ticker: 'KO', goal: 60.5 } });
  assert.ok(checkWatch({ ticker: 'KO', goal: '' }, [{ ticker: 'KO' }]).error); assert.ok(checkWatch({ ticker: '=A1', goal: '' }, []).error); assert.ok(checkWatch({ ticker: 'KO', goal: '0' }, []).error);
  const s = { bench: 'SPY', limit: 0.4, cash: [{ row: 11, broker: 'A', now: 0.15 }, { row: 12, broker: 'B', now: -2 }] }, form = { bench: 'SPY', limit: '40', cash11: '0,15', cash12: '-2' };
  assert.deepEqual(checkSettings(form, s), { changes: {} });
  assert.deepEqual(checkSettings({ ...form, bench: 'qqq', limit: '35%', cash11: '120,5' }, s).changes, { bench: 'QQQ', limit: 0.35, cash: [{ row: 11, broker: 'A', now: 120.5 }] });
  assert.ok(checkSettings({ ...form, limit: '140' }, s).error); assert.ok(checkSettings({ ...form, cash11: 'много' }, s).error);
});

/** Лист в памяти: понимает любые диапазоны вида 'Лист'!A5:K9 и запись. first — номер первой строки массива. */
function memorySheet(rows, first) {
  const parse = (r) => { const m = r.match(/!([A-Z])(\d+)(?::([A-Z])(\d+))?$/); return { c: m[1].charCodeAt(0) - 65, r: +m[2] - first, c2: (m[3] ?? m[1]).charCodeAt(0) - 65, r2: +(m[4] ?? m[2]) - first }; };
  return createSheets({ spreadsheetId: 'x', getAccessToken: () => 't', fetchImpl: async (url, { method, body }) => {
    if (method === 'POST') { for (const { range, values } of JSON.parse(body).data) { const { c, r } = parse(range); rows[r] ??= []; rows[r][c] = values[0][0]; } return { ok: true, json: async () => ({}) }; }
    const cut = (r) => { const a = parse(r), out = rows.slice(a.r, a.r2 + 1).map((x) => Array.from({ length: a.c2 - a.c + 1 }, (_, i) => x?.[a.c + i] ?? '')); return { values: out }; };
    return { ok: true, json: async () => ({ valueRanges: new URL(url).searchParams.getAll('ranges').map(cut) }) };
  } });
}
test('наблюдение: добавить, удалить вместе с повтором, вернуть; формулы не тронуты', async () => {
  const f = 'формула', line = (t, goal = '', note = '') => [t, f, f, f, f, f, f, f, f, f, goal, f, note], rows = [line('amd'), line(''), line('AMD', 440, 'ждать'), line('KO')], sheet = memorySheet(rows, 5);
  assert.equal(await sheet.addWatch({ ticker: 'NKE', goal: 40 }), 6); assert.deepEqual(rows[1], line('NKE', 40));
  await assert.rejects(sheet.addWatch({ ticker: 'KO', goal: null }), { code: 'EXISTS' });
  const item = parseTables({ watch: rows }).watch.find((w) => w.ticker === 'AMD'), saved = await sheet.removeWatch(item);
  assert.deepEqual(item.rows, [5, 7]); assert.deepEqual([rows[0], rows[2], rows[3]], [line(''), line(''), line('KO')]);
  await sheet.restoreWatch(saved); assert.deepEqual([rows[0], rows[2]], [line('amd'), line('AMD', 440, 'ждать')]);
  await assert.rejects(sheet.removeWatch({ rows: [8], ticker: 'AMD' }), { code: 'MOVED' });
});
test('настройки: наличные пишутся с учётом движений, формулы не тронуты', async () => {
  const rows = [['', 'Курс', 458], ['', 'Бенчмарк (тикер)', 'SPY'], ['', 'Макс. доля одной бумаги', 0.4], [], [], [], ['', 'Брокер'], ['', 'Freedom', 46338, 0.15, 0, 'F'], ['', 'Paidax', 46338, 1.17, -0.5932, 'F']], sheet = memorySheet(rows, 4);
  await sheet.saveSettings({ bench: 'QQQ', limit: 0.35, cash: [{ row: 12, broker: 'Paidax', now: 10 }] });
  assert.equal(rows[1][2], 'QQQ'); assert.equal(rows[2][2], 0.35); assert.deepEqual(rows[8], ['', 'Paidax', 46338, 10.5932, -0.5932, 'F']); assert.equal(rows[7][3], 0.15);
  await assert.rejects(sheet.saveSettings({ cash: [{ row: 11, broker: 'Paidax', now: 1 }] }), { code: 'MOVED' });
});
