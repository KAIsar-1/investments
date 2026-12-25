// Обычный скрипт в <head>: ставит сохранённую тему до первой отрисовки (см. js/store.js).
try {
  const theme = localStorage.getItem('inv.theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
} catch { /* хранилище недоступно: тема как в системе */ }
