// Пример для просмотра без входа (?demo). Все сделки, суммы и цены выдуманы.
import { toSerial } from './calc.js';
const TODAY = '2026-12-25';
const DEALS = [
  ['2024-05-02', 'KSPI', 'Покупка', 2, 118, 1.2, 'Freedom', 443], ['2025-12-18', 'KSPI', 'Продажа', 2, 131, 1.2, 'Freedom', 515],
  ['2025-01-14', 'AAPL', 'Покупка', 1, 212, 0.9, 'Freedom', 528], ['2025-01-14', 'KO', 'Покупка', 3, 62, 0.6, 'Freedom', 528],
  ['2026-02-10', 'META', 'Покупка', 0.5, 610, 0.5, 'Freedom', 497], ['2026-03-03', 'SPUS', 'Покупка', 5, 46, 1.4, 'Freedom', 495],
  ['2026-04-01', 'KO', 'Дивиденд', 0, 1.59, 0, 'Freedom', 490], ['2026-04-22', 'NVDA', 'Покупка', 3, 150, 0.8, 'Freedom', 487],
  ['2026-06-09', 'KO', 'Продажа', 3, 60.6, 0.6, 'Freedom', 480], ['2026-06-24', 'AAPL', 'Продажа', 1, 250, 0.8, 'Freedom', 478],
  ['2026-06-30', 'SPUS', 'Дивиденд', 0, 3.1, 0, 'Freedom', 478], ['2026-07-08', 'MSFT', 'Покупка', 1, 420, 0.9, 'Freedom', 476],
  ['2026-08-19', 'META', 'Продажа', 0.5, 715.2, 0.5, 'Freedom', 471], ['2026-09-02', 'NVDA', 'Покупка', 1, 190, 0.4, 'Paidax', 470],
  ['2026-10-05', 'AMD', 'Покупка', 2, 210, 0.9, 'Freedom', 466], ['2026-12-18', 'SPUS', 'Дивиденд', 0, 3.3, 0, 'Freedom', 460],
];
const PRICES = { SPY: ['SPDR S&P 500', 510, 740, 0.6], 'CURRENCY:USDKZT': ['', 443, 460, 0], KSPI: ['Kaspi.kz', 118, 131, 0.2], AAPL: ['Apple', 180, 262, 0.4], KO: ['Coca-Cola', 60, 64, 0.2], META: ['Meta', 470, 735, 0.9], SPUS: ['S&P 500 Sharia ETF', 38, 52, 0.4], NVDA: ['NVIDIA', 90, 182, 0.7], MSFT: ['Microsoft', 395, 455, 1.1], AMD: ['AMD', 150, 196, -1.3] };
const WATCH = [['KO', 'Coca-Cola', 64, 0.018, -0.11, 24.1, 65], ['CRM', 'Salesforce', 241, -0.042, -0.23, 31.5, 225], ['INTU', 'Intuit', 612, 0.026, -0.19, 38, 590], ['UBER', 'Uber', 81, -0.031, -0.17, 15.8, 82]];

export function createDemoSheets() {
  const today = toSerial(TODAY), start = toSerial('2024-05-03'), dates = [], names = Object.keys(PRICES);
  for (let d = start; d < today; d += 7) dates.push(d);
  for (let y = 2024, m = 5; y < 2026 || m < 12; m === 12 ? (y++, m = 1) : m++) dates.push(toSerial(new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)));
  dates.push(today);
  const days = [...new Set(dates)].filter((d) => d >= start).sort((a, b) => a - b);
  const priceOn = (t, d) => { const [, a, b] = PRICES[t], k = (d - start) / (today - start), i = names.indexOf(t); return (a + (b - a) * k) * (1 + (0.05 * Math.sin(d / 23 + i) + 0.025 * Math.sin(d / 7 + i * 2)) * (t.startsWith('CURR') ? 0.2 : t.startsWith('SP') ? 0.6 : 1) * (d === today ? 0 : 1)); };
  const deals = DEALS.map(([date, t, op, q, price, fee, broker, rate]) => [toSerial(date), t, op, q || '', price, fee, 0, '', '', broker, '', rate]);
  const watch = WATCH.map(([t, name, price, month, max, pe, goal]) => [t, name, '', price, month, '', '', max, pe, '', goal, '', '']);
  let cash = 42.5, paidax = 0, bench = 'SPY', limit = 0.4;
  return {
    async load() {
      return { deals, watch, settings: [['', 460], ['', bench], ['', limit], ['', 90], ['', 252], [], ['Брокер'], ['Freedom', '', '', '', cash], ['Paidax', '', '', '', paidax], ['ИТОГО']],
        prices: [['Тикер', ...names], ['', ...names.map((t) => PRICES[t][0])], ['', ...names.map((t) => PRICES[t][2])], ['', ...names.map((t) => PRICES[t][3])], ...days.map((d) => [d, ...names.map((t) => priceOn(t, d))])] };
    },
    async addDeal(d) {
      const sum = d.op === 'Дивиденд' ? d.price : d.qty * d.price;
      deals.push([toSerial(d.date), d.ticker, d.op, d.qty || '', d.price, d.fee, 0, '', '', d.broker, d.note ?? '', 460]);
      cash += (d.op === 'Покупка' ? -sum : sum) - d.fee;
      return deals.length + 3;
    },
    async setGoal({ row, goal }) { watch[row - 5][10] = goal ?? ''; },
    async saveSettings(s) { bench = s.bench ?? bench; limit = s.limit ?? limit; for (const c of s.cash ?? []) if (c.broker === 'Freedom') cash = c.now; else paidax = c.now; },
    async addWatch({ ticker, goal }) {
      const known = PRICES[ticker];
      watch.push([ticker, known?.[0] ?? '', '', known?.[2] ?? '', '', '', '', '', '', '', goal ?? '', '', '']);
      return watch.length + 4;
    },
    async removeWatch({ rows }) { return rows.map((row) => { const cells = watch[row - 5]; watch[row - 5] = []; return { row, cells }; }); },
    async restoreWatch(saved) { for (const { row, cells } of saved) watch[row - 5] = cells; },
  };
}
export const DEMO_TODAY = TODAY;
