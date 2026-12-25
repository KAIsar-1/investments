// Настройки этого браузера. Ключи начинаются с inv., чтобы не пересекаться с PFA на том же адресе.
const KEYS = { sheet: 'inv.spreadsheetId', theme: 'inv.theme' };
const ID = /^[A-Za-z0-9_-]{25,128}$/;
const URL_PATTERN = /^(?:https:\/\/)?docs\.google\.com\/(?:a\/[A-Za-z0-9.-]+\/)?spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:[/?#].*)?$/i;

/** Ссылка на Google Таблицу или сам ID -> ID; null, если это что-то другое. */
export function parseSheetLink(value) {
  const s = String(value ?? '').trim(), id = s.match(URL_PATTERN)?.[1] ?? s;
  return ID.test(id) ? id : null;
}
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key, value) => { try { if (value) localStorage.setItem(key, value); else localStorage.removeItem(key); } catch { /* хранилище недоступно: до закрытия страницы */ } };
export const getSheetId = () => parseSheetLink(read(KEYS.sheet));
export const setSheetId = (id) => write(KEYS.sheet, id);
export const getTheme = () => { const t = read(KEYS.theme); return t === 'light' || t === 'dark' ? t : 'system'; };
export function setTheme(theme) {
  write(KEYS.theme, theme === 'system' ? null : theme);
  if (theme === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
}
