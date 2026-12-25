// Публичные настройки сайта. Секретов здесь нет: Client ID не секретный, ID таблицы сюда не вписывают —
// его вставляют ссылкой на каждом устройстве, и он остаётся только в этом браузере.
export const CONFIG = Object.freeze({
  // Тот же OAuth Client ID, что у PFA: сайты живут на одном адресе https://kaisar-1.github.io, поэтому вход у них общий.
  CLIENT_ID: '981550740129-m70uha701v0fv0jon4equ1r98580edaj.apps.googleusercontent.com',
});
