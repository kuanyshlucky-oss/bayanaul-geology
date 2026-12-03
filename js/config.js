/* Подключение личного кабинета к Supabase.
   Пока поля пустые — кабинет работает в ДЕМО-режиме (данные только в этом браузере).
   Как заполнить: Supabase → Project Settings → API → Project URL и anon public key.
   anon-ключ публичный, его можно хранить в репозитории (доступ защищён правилами RLS из supabase/schema.sql). */
window.BG_CONFIG = {
  supabaseUrl: '',
  supabaseKey: ''
};
