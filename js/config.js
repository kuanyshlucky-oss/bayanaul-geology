/* Подключение личного кабинета к Supabase.
   Пока поля пустые — кабинет работает в ДЕМО-режиме (данные только в этом браузере).
   Как заполнить: Supabase → Project Settings → API → Project URL и anon public key.
   anon-ключ публичный, его можно хранить в репозитории (доступ защищён правилами RLS из supabase/migrations). */
window.BG_CONFIG = {
  supabaseUrl: 'https://nxafhgqtmkpyksejvhvr.supabase.co',
  supabaseKey: 'sb_publishable_DTxYTzSQgMCwSehrQ-mHow_Ut8xnJZP',
  /* Проверка «я не робот» на входе: вставьте сюда Site Key из Cloudflare Turnstile (см. docs/НАСТРОЙКА.md), затем включите Captcha в Supabase → Authentication → Attack Protection. */
  turnstileSiteKey: ''
};
