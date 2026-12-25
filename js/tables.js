// Чтение листов таблицы: сырые значения Google Sheets -> данные для расчётов. Без сети.
import { BUY, SELL, DIVIDEND, ACCOUNT_FEE } from './calc.js';

export const RANGES = Object.freeze({ deals: "'Сделки'!A4:L2000", settings: "'Настройки'!B4:G40", watch: "'Наблюдение'!A5:M200", prices: "'Цены'!A3:BI800" });
export const OPS = [BUY, SELL, DIVIDEND, ACCOUNT_FEE];
const number = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const text = (v) => (typeof v === 'string' && !v.startsWith('#') ? v.trim() : typeof v === 'number' ? String(v) : '');
const ticker = (v) => text(v).toUpperCase();

export function parseTables({ deals = [], settings = [], watch = [], prices = [] }) {
  const problems = [], rate = number(settings[0]?.[1]) ?? null, list = [];
  deals.forEach((r, i) => {
    const row = i + 4, op = text(r[2]);
    if (!text(r[1]) && !op) return;
    const isTrade = op === BUY || op === SELL;
    const d = { row, date: number(r[0]), ticker: ticker(r[1]), op, qty: number(r[3]) ?? 0, price: number(r[4]) ?? 0, fee: number(r[5]) ?? 0, tax: number(r[6]) ?? 0, broker: text(r[9]), note: text(r[10]), rate: number(r[11]) ?? rate };
    if (d.date === null || !d.ticker || !OPS.includes(op) || (isTrade && !(d.qty > 0))) { problems.push(row); return; }
    d.date = Math.floor(d.date);
    list.push(d);
  });

  const cash = [], head = settings.findIndex((r) => text(r[0]) === 'Брокер');
  for (let i = head + 1; head >= 0 && i < settings.length; i++) {
    const name = text(settings[i][0]);
    if (!name || name === 'ИТОГО') break;
    cash.push({ row: i + 4, broker: name, now: number(settings[i][4]) ?? 0 });
  }

  const goals = new Map();
  watch.forEach((r, i) => {
    const t = ticker(r[0]);
    if (!t) return;
    const item = { row: i + 5, ticker: t, name: text(r[1]) || t, price: number(r[3]), month: number(r[4]), fromMax: number(r[7]), pe: number(r[8]), goal: number(r[10]), note: text(r[12]) };
    const old = goals.get(t); // один тикер в списке дважды: берём строку, где задана цель
    const best = !old || (old.goal === null && item.goal !== null) ? item : old;
    goals.set(t, { ...best, rows: [...(old?.rows ?? []), item.row] });
  });

  const heads = (prices[0] ?? []).slice(1).map(text), rows = prices.slice(4).filter((r) => number(r[0]) !== null);
  const quotes = new Map(), series = new Map();
  heads.forEach((t, k) => {
    if (!t || series.has(t)) return;
    quotes.set(t, { name: text(prices[1]?.[k + 1]), price: number(prices[2]?.[k + 1]), change: number(prices[3]?.[k + 1]) });
    series.set(t, rows.map((r) => number(r[k + 1])));
  });
  return {
    deals: list, problems, watch: [...goals.values()],
    settings: { rate, bench: ticker(settings[1]?.[1]) || 'SPY', limit: number(settings[2]?.[1]) ?? 0.4, cash },
    prices: { dates: rows.map((r) => Math.floor(r[0])), quotes, series },
  };
}
