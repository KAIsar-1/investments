// Расчёты трекера: чистые функции без сети и страницы. Даты — порядковые номера дней Google Таблиц (целые).
export const BUY = 'Покупка', SELL = 'Продажа', DIVIDEND = 'Дивиденд', ACCOUNT_FEE = 'Комиссия счёта';
const EPS = 1e-6;
const ORDER = { [BUY]: 0, [SELL]: 1, [DIVIDEND]: 2, [ACCOUNT_FEE]: 3 };

export const amountOf = (d) => (d.op === DIVIDEND ? d.price : d.op === ACCOUNT_FEE ? 0 : d.qty * d.price);
/** Комиссия и налог сделки вместе. */
export const costOf = (d) => d.fee + d.tax;
/** По дате; в один день покупки раньше продаж, чтобы не продать ещё не купленное. */
export const inOrder = (deals) => [...deals].sort((a, b) => a.date - b.date || ORDER[a.op] - ORDER[b.op] || a.row - b.row);

/** Позиции по средней цене. Возвращает Map тикер -> позиция. */
export function buildPositions(deals) {
  const map = new Map();
  for (const d of inOrder(deals)) {
    if (d.op === ACCOUNT_FEE) continue;
    let p = map.get(d.ticker);
    if (!p) map.set(d.ticker, p = { ticker: d.ticker, qty: 0, cost: 0, realized: 0, dividends: 0, costs: 0, soldQty: 0, soldCost: 0, soldSum: 0, first: null, exit: null, brokers: new Map(), oversold: false });
    p.costs += costOf(d);
    if (d.op === BUY) {
      p.first ??= d.date;
      p.qty += d.qty; p.cost += amountOf(d);
      p.brokers.set(d.broker, (p.brokers.get(d.broker) ?? 0) + d.qty);
    } else if (d.op === SELL) {
      if (d.qty > p.qty + EPS) p.oversold = true;
      const basis = p.qty > EPS ? Math.min(d.qty / p.qty, 1) * p.cost : 0;
      p.realized += amountOf(d) - basis;
      p.soldQty += d.qty; p.soldCost += basis; p.soldSum += amountOf(d);
      p.qty -= d.qty; p.cost -= basis; p.exit = d.date;
      p.brokers.set(d.broker, (p.brokers.get(d.broker) ?? 0) - d.qty);
      if (p.qty < EPS) { p.qty = 0; p.cost = 0; }
    } else p.dividends += d.price;
  }
  for (const p of map.values()) p.avg = p.qty > 0 ? p.cost / p.qty : 0;
  return map;
}

/** Последняя строка prices.dates не позже date; -1, если такой нет. */
export function indexAt(dates, date) {
  let lo = 0, hi = dates.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (dates[m] <= date) lo = m + 1; else hi = m; }
  return lo - 1;
}

/**
 * Цена бумаги на каждую дату в тех же единицах, что и сделки.
 * История Google пересчитана на дробления акций, а сделки записаны по ценам того дня: разница в разы — это дробление.
 * Для бумаг без истории (KASE) цена между сделками идёт по прямой от одной сделки к другой.
 */
export function priceSeries(ticker, deals, prices) {
  const own = inOrder(deals).filter((d) => d.ticker === ticker && (d.op === BUY || d.op === SELL) && d.price > 0);
  const raw = prices.series.get(ticker);
  if (raw?.some((v) => v !== null)) {
    const ratios = own.map((d) => { const v = raw[indexAt(prices.dates, d.date)]; return v ? d.price / v : null; }).filter((v) => v !== null).sort((a, b) => a - b);
    const mid = ratios.length ? ratios[ratios.length >> 1] : 1;
    let factor = 1;
    if (mid > 1.7) factor = Math.round(mid);
    else if (mid < 0.6) factor = 1 / Math.round(1 / mid);
    return { values: raw.map((v) => (v === null ? null : v * factor)), factor, estimated: false };
  }
  const values = prices.dates.map((date) => {
    const after = own.find((d) => d.date >= date), before = own.findLast((d) => d.date <= date);
    if (!before) return after?.price ?? null;
    if (!after || after.date === before.date) return before.price;
    return before.price + (after.price - before.price) * (date - before.date) / (after.date - before.date);
  });
  return { values, factor: 1, estimated: true };
}

/**
 * История портфеля по датам листа «Цены»: value — стоимость бумаг, bench — те же покупки в бенчмарке
 * (продали долю бумаги — продаётся та же доля её «двойника»), growth — рост без пополнений и выводов.
 */
export function buildHistory(deals, prices, benchTicker) {
  const ordered = inOrder(deals), start = ordered[0]?.date;
  if (start === undefined || !prices.dates.length) return { points: [], benchProfit: null, estimated: [] };
  const tickers = [...new Set(ordered.filter((d) => d.op === BUY).map((d) => d.ticker))];
  const series = new Map(tickers.map((t) => [t, priceSeries(t, ordered, prices)]));
  const bench = prices.series.get(benchTicker) ?? null;
  const qty = new Map(), last = new Map(), twin = new Map();
  let next = 0, prev = 0, growth = 1, benchPaid = 0, benchGot = 0;
  const points = [];
  for (let i = Math.max(indexAt(prices.dates, start), 0); i < prices.dates.length; i++) {
    let into = 0, out = 0;
    for (; next < ordered.length && ordered[next].date <= prices.dates[i]; next++) {
      const d = ordered[next], sum = amountOf(d), had = qty.get(d.ticker) ?? 0, spy = bench?.[Math.max(indexAt(prices.dates, d.date), 0)];
      if (d.op === BUY) {
        into += sum + costOf(d); qty.set(d.ticker, had + d.qty); last.set(d.ticker, d.price);
        if (spy) { twin.set(d.ticker, (twin.get(d.ticker) ?? 0) + sum / spy); benchPaid += sum; }
      } else if (d.op === SELL) {
        out += sum - costOf(d); last.set(d.ticker, d.price);
        const part = had > EPS ? Math.min(d.qty / had, 1) : 0, units = twin.get(d.ticker) ?? 0;
        if (spy) { benchGot += units * part * spy; twin.set(d.ticker, units * (1 - part)); }
        qty.set(d.ticker, had - d.qty < EPS ? 0 : had - d.qty);
      } else out += sum - costOf(d);
    }
    let value = 0, units = 0;
    for (const [t, q] of qty) if (q > 0) value += q * (series.get(t)?.values[i] ?? last.get(t) ?? 0);
    for (const u of twin.values()) units += u;
    if (prev + into > 0) growth *= Math.max((value + out) / (prev + into), 0);
    points.push({ date: prices.dates[i], value, bench: bench?.[i] ? units * bench[i] : null, growth, active: prev > 0 || into > 0 });
    prev = value;
  }
  const end = points.at(-1);
  return { points, benchProfit: end?.bench === null || !end ? null : end.bench + benchGot - benchPaid, estimated: tickers.filter((t) => series.get(t).estimated), splits: tickers.filter((t) => series.get(t).factor !== 1) };
}

const DAY = 864e5, EPOCH = Date.UTC(1899, 11, 30);
export const toDate = (serial) => new Date(EPOCH + Math.floor(serial) * DAY);
export const toSerial = (iso) => Math.round((Date.parse(iso + 'T00:00:00Z') - EPOCH) / DAY);
export const toIso = (serial) => toDate(serial).toISOString().slice(0, 10);

/** Доходность по месяцам: [{ year, months: [12 чисел или null], total }], новые годы сверху. */
export function monthlyReturns(points) {
  const years = new Map();
  let before = 1;
  for (let i = 0; i < points.length;) {
    const key = toIso(points[i].date).slice(0, 7);
    let j = i, active = false;
    while (j < points.length && toIso(points[j].date).slice(0, 7) === key) active = points[j++].active || active;
    const end = points[j - 1].growth, year = +key.slice(0, 4);
    if (!years.has(year)) years.set(year, Array(12).fill(null));
    years.get(year)[+key.slice(5) - 1] = active && before > 0 ? end / before - 1 : null;
    before = end; i = j;
  }
  return [...years].sort((a, b) => b[0] - a[0]).map(([year, months]) => ({ year, months, total: months.reduce((s, v) => s * (1 + (v ?? 0)), 1) - 1 }));
}

/** Годовая доходность по датам денежных потоков; null, если посчитать нельзя. */
export function xirr(deals, endValue, today) {
  const flows = deals.map((d) => [(today - d.date) / 365, (d.op === BUY ? -1 : 1) * amountOf(d) - costOf(d)]);
  const at = (r) => flows.reduce((s, [y, c]) => s + c * (1 + r) ** y, endValue);
  let lo = -0.95, hi = 10;
  if (!(at(lo) > 0 !== at(hi) > 0)) return null;
  const up = at(lo) > 0;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (at(m) > 0 === up) lo = m; else hi = m; }
  return lo;
}

/** Все показатели одним объектом. data — результат parseTables. */
export function summarize(data, today) {
  const { deals, prices, settings } = data;
  const all = [...buildPositions(deals).values()], accountFee = deals.filter((d) => d.op === ACCOUNT_FEE).reduce((s, d) => s + costOf(d), 0);
  const open = all.filter((p) => p.qty > 0).map((p) => {
    const quote = prices.quotes.get(p.ticker), lastDeal = inOrder(deals).findLast((d) => d.ticker === p.ticker && d.op !== DIVIDEND);
    const price = quote?.price ?? lastDeal.price, value = p.qty * price, ch = quote?.change ?? 0;
    return { ...p, name: quote?.name || p.ticker, price, priced: quote?.price != null, value, gain: value - p.cost, day: value - value / (1 + ch / 100) };
  }).sort((a, b) => b.value - a.value);
  const value = open.reduce((s, p) => s + p.value, 0);
  for (const p of open) p.share = value ? p.value / value : 0;
  const sum = (list, key) => list.reduce((s, p) => s + p[key], 0);
  const parts = { gain: sum(open, 'gain'), realized: sum(all, 'realized'), dividends: sum(all, 'dividends'), costs: sum(all, 'costs') + accountFee };
  const total = parts.gain + parts.realized + parts.dividends - parts.costs;
  const history = buildHistory(deals, prices, settings.bench), day = sum(open, 'day'), cash = sum(settings.cash, 'now');
  const closed = all.filter((p) => p.soldQty > 0).map((p) => {
    // у частично проданных бумаг комиссии и дивиденды общие, поэтому они показаны целиком
    const net = p.realized + p.dividends - p.costs;
    return { ...p, partial: p.qty > 0, net, pct: p.soldCost ? net / p.soldCost : 0, days: p.exit - p.first };
  }).sort((a, b) => b.exit - a.exit);
  return { open, closed, value, cash, cashBy: settings.cash.filter((c) => Math.abs(c.now) >= 0.005), assets: value + cash, parts, total, day, dayPct: value - day ? day / (value - day) : 0, xirr: xirr(deals, value, today),
    history, versus: history.benchProfit === null ? null : total - history.benchProfit, returns: monthlyReturns(history.points), oversold: all.filter((p) => p.oversold).map((p) => p.ticker) };
}

/** Данные одного брокера; 'all' — без отбора. Цены и список наблюдения общие. */
export const forBroker = (data, broker) => (broker === 'all' ? data : { ...data, deals: data.deals.filter((d) => d.broker === broker), settings: { ...data.settings, cash: data.settings.cash.filter((c) => c.broker === broker) } });
export const brokersOf = (data) => [...new Set([...data.settings.cash.map((c) => c.broker), ...data.deals.map((d) => d.broker)])].filter(Boolean);

/** Риск бумаги по недельным ценам: изменения, годовая волатильность за полгода, просадка от максимума за год. */
export function riskOf(values, dates) {
  const end = dates.length - 1, now = values?.[end];
  if (!now) return null;
  const at = (days) => values[indexAt(dates, dates[end] - days)] ?? null, change = (days) => { const v = at(days); return v ? now / v - 1 : null; };
  const weekly = [];
  for (let k = 26; k >= 0; k--) { const v = at(k * 7); if (v) weekly.push(v); }
  const logs = weekly.slice(1).map((v, i) => Math.log(v / weekly[i])), mean = logs.reduce((s, v) => s + v, 0) / logs.length;
  const vol = logs.length > 7 ? Math.sqrt(logs.reduce((s, v) => s + (v - mean) ** 2, 0) / (logs.length - 1) * 52) : null;
  const year = values.slice(Math.max(indexAt(dates, dates[end] - 365), 0)).filter((v) => v !== null);
  return { week: change(7), month: change(30), quarter: change(91), vol, drawdown: now / Math.max(...year) - 1, level: vol === null ? '—' : vol < 0.25 ? 'низкий' : vol < 0.45 ? 'средний' : 'высокий' };
}
