// Google Sheets API: чтение листов, запись новой сделки, списка наблюдения и целевой цены. Токен и fetch передаются снаружи.
import { RANGES } from './tables.js';
import { toSerial } from './calc.js';

const BASE = 'https://sheets.googleapis.com/v4/spreadsheets/';
const FIRST_ROW = 4, LAST_ROW = 2000;
const WATCH_FIRST = 5, WATCH_LAST = 100; // до этой строки на листе «Наблюдение» протянуты формулы
const sameTicker = (cell, ticker) => String(cell ?? '').trim().toUpperCase() === ticker;

export class SheetsError extends Error {
  constructor(code, message) { super(message); this.name = 'SheetsError'; this.code = code; }
}
const byStatus = (status) => {
  if (status === 401) return new SheetsError('AUTH', 'Вход в Google истёк. Войдите ещё раз.');
  if (status === 403) return new SheetsError('DENIED', 'У этого аккаунта Google нет доступа к таблице.');
  if (status === 404) return new SheetsError('NOT_FOUND', 'Таблица не найдена. Проверьте ссылку в настройках.');
  if (status === 400) return new SheetsError('WRONG_SHEET', 'В таблице нет нужных листов: «Сделки», «Настройки», «Наблюдение», «Цены».');
  if (status === 429) return new SheetsError('LIMIT', 'Google просит подождать. Повторите через минуту.');
  return new SheetsError('HTTP', `Google Таблицы ответили ошибкой ${status}. Повторите позже.`);
};

/** Строка листа «Сделки»: колонки A–G и J–K. Колонки H, I и L считает сама таблица. */
export function dealCells(deal) {
  return [
    [toSerial(deal.date), deal.ticker, deal.op, deal.op === 'Дивиденд' ? '' : deal.qty, deal.price, deal.fee, 0],
    [deal.broker, deal.note ?? ''],
  ];
}

export function createSheets({ spreadsheetId, getAccessToken, fetchImpl = globalThis.fetch.bind(globalThis) }) {
  async function call(path, { method = 'GET', body } = {}) {
    const token = getAccessToken();
    if (!token) throw byStatus(401);
    let response;
    try {
      response = await fetchImpl(BASE + encodeURIComponent(spreadsheetId) + path, { method, cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    } catch { throw new SheetsError('OFFLINE', 'Нет связи с Google. Проверьте интернет.'); }
    if (!response.ok) throw byStatus(response.status);
    return response.json();
  }
  const get = async (ranges) => {
    const query = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' });
    for (const r of ranges) query.append('ranges', r);
    return (await call('/values:batchGet?' + query)).valueRanges.map((r) => r.values ?? []);
  };
  const put = (data) => call('/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'RAW', data } });

  return Object.freeze({
    async load() {
      const names = Object.keys(RANGES), values = await get(Object.values(RANGES));
      return Object.fromEntries(names.map((name, i) => [name, values[i]]));
    },
    /** Пишет сделку в первую строку после последней заполненной и читает её обратно. Возвращает номер строки. */
    async addDeal(deal) {
      const [rows] = await get([`'Сделки'!A${FIRST_ROW}:G${LAST_ROW}`]);
      const last = rows.findLastIndex((r) => r.some((v) => v !== '' && v !== null)), row = FIRST_ROW + last + 1;
      if (row > LAST_ROW) throw new SheetsError('FULL', 'На листе «Сделки» закончились подготовленные строки.');
      const [main, extra] = dealCells(deal), ranges = [`'Сделки'!A${row}:G${row}`, `'Сделки'!J${row}:K${row}`];
      await put([{ range: ranges[0], values: [main] }, { range: ranges[1], values: [extra] }]);
      const [[saved = []]] = await get([ranges[0]]);
      if (saved[0] !== main[0] || saved[1] !== main[1] || saved[2] !== main[2] || saved[4] !== main[4]) throw new SheetsError('UNSURE', `Сделка могла записаться не полностью. Проверьте строку ${row} на листе «Сделки».`);
      return row;
    },
    /** Меняет целевую цену. Сначала проверяет, что в строке всё ещё тот же тикер. */
    async setGoal({ row, ticker, goal }) {
      const [[cell = []]] = await get([`'Наблюдение'!A${row}`]).then(([v]) => [v.length ? v : [[]]]);
      if (!sameTicker(cell[0], ticker)) throw new SheetsError('MOVED', 'Список наблюдения изменился в таблице. Обновите страницу.');
      await put([{ range: `'Наблюдение'!K${row}`, values: [[goal ?? '']] }]);
    },
    /**
     * Меняет бенчмарк, лимит и наличные; пишет только переданное. «Наличные сейчас» в таблице — формула
     * «остаток на дату + движения после неё», поэтому пишем такой остаток, чтобы в сумме вышло введённое число.
     */
    async saveSettings({ bench, limit, cash = [] }) {
      const wanted = [...(bench === undefined ? [] : [[5, 'Бенчмарк']]), ...(limit === undefined ? [] : [[6, 'Макс. доля']]), ...cash.map((c) => [c.row, c.broker])];
      if (!wanted.length) return;
      const now = await get(wanted.map(([row]) => `'Настройки'!B${row}:F${row}`));
      if (wanted.some(([, label], i) => !String(now[i][0]?.[0] ?? '').startsWith(label))) throw new SheetsError('MOVED', 'Лист «Настройки» изменился в таблице. Обновите страницу.');
      const data = [];
      if (bench !== undefined) data.push({ range: "'Настройки'!C5", values: [[bench]] });
      if (limit !== undefined) data.push({ range: "'Настройки'!C6", values: [[limit]] });
      cash.forEach((c, i) => { const moves = Number(now[wanted.length - cash.length + i][0][3]) || 0; data.push({ range: `'Настройки'!D${c.row}`, values: [[Number((c.now - moves).toFixed(6))]] }); });
      await put(data);
    },
    /** Добавляет бумагу в первую свободную строку списка: тикер в A, цель в K. Остальное считают формулы строки. */
    async addWatch({ ticker, goal }) {
      const [rows] = await get([`'Наблюдение'!A${WATCH_FIRST}:A${WATCH_LAST}`]), cells = Array.from({ length: WATCH_LAST - WATCH_FIRST + 1 }, (_, i) => rows[i]?.[0] ?? '');
      if (cells.some((c) => sameTicker(c, ticker))) throw new SheetsError('EXISTS', `${ticker} уже есть в списке.`);
      const free = cells.findIndex((c) => String(c).trim() === '');
      if (free < 0) throw new SheetsError('FULL', 'На листе «Наблюдение» закончились подготовленные строки.');
      const row = WATCH_FIRST + free;
      await put([{ range: `'Наблюдение'!A${row}`, values: [[ticker]] }, { range: `'Наблюдение'!K${row}`, values: [[goal ?? '']] }]);
      return row;
    },
    /** Убирает бумагу из списка: очищает тикер, цель и заметку, формулы строк остаются. Возвращает очищенное для отмены. */
    async removeWatch({ rows, ticker }) {
      const now = await get(rows.map((row) => `'Наблюдение'!A${row}:M${row}`)), saved = rows.map((row, i) => ({ row, cells: now[i][0] ?? [] }));
      if (saved.some(({ cells }) => !sameTicker(cells[0], ticker))) throw new SheetsError('MOVED', 'Список наблюдения изменился в таблице. Обновите страницу.');
      await put(rows.flatMap((row) => ['A', 'K', 'M'].map((c) => ({ range: `'Наблюдение'!${c}${row}`, values: [['']] }))));
      return saved.map(({ row, cells }) => ({ row, ticker: cells[0], goal: cells[10] ?? '', note: cells[12] ?? '' }));
    },
    /** Отмена удаления: возвращает значения на место, если строки ещё свободны. */
    async restoreWatch(saved) {
      const now = await get(saved.map(({ row }) => `'Наблюдение'!A${row}`));
      if (now.some((v) => String(v[0]?.[0] ?? '').trim() !== '')) throw new SheetsError('MOVED', 'Строка уже занята другой бумагой. Добавьте тикер заново.');
      await put(saved.flatMap(({ row, ticker, goal, note }) => [['A', ticker], ['K', goal], ['M', note]].map(([c, v]) => ({ range: `'Наблюдение'!${c}${row}`, values: [[v]] }))));
    },
  });
}
