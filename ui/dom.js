// Маленькие помощники страницы: элементы создаются через DOM, разметка из строк не собирается.
const SVG = 'http://www.w3.org/2000/svg';
export function h(tag, props = {}, ...children) {
  const svg = tag === 'svg' || tag === 'path' || tag === 'circle' || tag === 'rect', node = svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'style') for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v);
    else if (key === 'value') node.value = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
const ICONS = {
  home: 'M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5', port: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16', deals: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  watch: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5',
  up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', refresh: 'M20 12a8 8 0 11-2.3-5.7M20 4v4h-4',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 100 4 2 2 0 000-4M9 15a2 2 0 100 4 2 2 0 000-4',
};
export const icon = (name) => h('svg', { class: 'i', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: ICONS[name] }));
export const logo = () => h('svg', { class: 'logo', viewBox: '0 0 96 96', 'aria-hidden': 'true' }, h('rect', { width: 96, height: 96, rx: 22 }), h('path', { d: 'M48 76V50' }), h('path', { class: 'leaf', d: 'M48 54C48 37 36 27 20 27C20 44 31 54 48 54Z' }), h('path', { class: 'leaf new', d: 'M48 46C48 30 59 20 76 20C76 36 65 46 48 46Z' }));

export const num = (v, d = 2) => Math.abs(v).toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Для строк «меньше нуля» учитываем округление: −0,00 не показываем. */
const minus = (v, d) => v < 0 && Math.abs(v) >= 0.5 / 10 ** d;
export const usd = (v, d = 2) => (minus(v, d) ? '−' : '') + '$' + num(v, d);
export const signed = (v) => (minus(v, 2) ? '−' : '+') + '$' + num(v);
export const pct = (v, d = 1) => (minus(v * 100, d) ? '−' : '+') + num(v * 100, d) + '%';
export const kzt = (v) => (minus(v, 0) ? '−' : '') + num(v, 0) + ' ₸';
export const qty = (v) => v.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
export const price = (v) => usd(v, Math.abs(v) < 1 && v !== 0 ? 4 : 2);
export const tone = (v) => (v < 0 ? 'down' : 'up');
/** «0,40», «1 200.5» -> число; NaN, если это не число. */
export const readNumber = (s) => { const t = String(s).replace(/[\s ]/g, '').replace(',', '.'); return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : NaN; };
