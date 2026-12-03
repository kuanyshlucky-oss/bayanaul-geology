# Bayanaul Geology

Сайт компании Bayanaul Geology — геология, гидрогеология, геодезия и разведка ТПИ.

## Структура
- `index.html` — страница (дизайн и логика)
- `content/` — содержимое, которое редактируется через админку:
  - `news.json` — новости
  - `gallery.json` — фото объектов
  - `services.json` — услуги
  - `settings.json` — телефон, WhatsApp, адрес, соцсети
- `media/` — фото, видео, логотип
- `.pages.yml` — настройки админки Pages CMS

## Как редактировать (админка)
1. Откройте https://app.pagescms.org и войдите через GitHub (аккаунт с доступом к этому репозиторию).
2. Выберите репозиторий и раздел: «Новости», «Фото объектов», «Услуги» или «Контакты и соцсети».
3. Измените и нажмите «Save» — через 1–2 минуты изменения появятся на сайте.

Дизайн и новые разделы меняются в `index.html`.

## Личный кабинет (бэк на Supabase)
Раздел `#cabinet`: только вход по email и паролю для сотрудников, профиль, заявки. **Регистрации на сайте нет**: аккаунты создаёт руководство в «Админке». Заявки с главной формы сайта по-прежнему принимаются от любого посетителя.

Пока `js/config.js` пустой, кабинет работает в **демо-режиме** (данные только в браузере). Чтобы подключить сервер:
1. Создайте бесплатный проект на https://supabase.com.
2. В **SQL Editor** по очереди выполните `supabase/migrations/001_client_cabinet.sql`, `002_staff_roles.sql`, `003_documents.sql` и `004_grants.sql` (последняя выдаёт права на таблицы) (таблицы, правила доступа RLS, роли, журнал, документы, версии, поиск, закрытое хранилище файлов `documents`).
3. В **Project Settings → API** скопируйте *Project URL* и *anon public key* в `js/config.js`.
4. В **Authentication → URL Configuration** укажите адрес сайта (Site URL) и добавьте его же в Redirect URLs — нужно для писем-приглашений и сброса пароля.
5. **Закройте регистрацию:** Authentication → Sign In / Providers (Sign In / Up) → отключите **Allow new users to sign up**. Создание аккаунтов через «Админку» при этом продолжит работать.
6. Заявки и их статусы (`new`, `work`, `done`, `cancel`) менеджер смотрит и меняет в **Table Editor → requests**; клиент видит статус у себя в кабинете.

## Админка аккаунтов сотрудников (этап 1 ТЗ)
Раздел `#admin` виден только роли `admin`: создание сотрудников (приглашение на email или временный пароль), смена роли, блокировка, сброс пароля. Все действия пишутся в `audit_log`.

Подключение (после шагов выше):
1. **Первый администратор.** Регистрации на сайте нет, поэтому создайте себя вручную: Supabase → Authentication → Users → **Add user** (email, пароль, галочка Auto Confirm User). Затем в SQL Editor выполните (подставьте свой email):
   `update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');`
2. **Серверная функция.** Установите [Supabase CLI](https://supabase.com/docs/guides/cli), затем в папке проекта:
   - `supabase login` и `supabase link --project-ref ВАШ_REF`
   - `supabase secrets set SITE_URL=https://kuanyshlucky-oss.github.io/bayanaul-geology/`
   - `supabase functions deploy admin-users`
   - `supabase functions deploy index-document --import-map supabase/functions/import_map.json` (читает Excel, Word, PDF для поиска)
   - `supabase functions deploy doc-access` (временные ссылки на просмотр и скачивание, с записью в журнал)
3. Войдите в «Кабинет» под своим аккаунтом — в меню появится «Админка». Новый сотрудник по приглашению или временному паролю при первом входе сам задаёт пароль.

Сервисный ключ Supabase (`service_role`) нужен только функции, Supabase подставляет его сам. Никогда не добавляйте его в код сайта или в GitHub.

Проверка кода: `cd supabase/functions && deno test -A --import-map=import_map.json admin-users/logic_test.ts _shared/extract_test.ts`.

Документы (этап 2): загрузка идёт в закрытое хранилище, затем вызываются `upload_document` (версия) и `index-document` (текст в индекс). Поиск: `search_documents(...)` находит слово, номер, дату в любом формате; для Excel показывает вкладку и ячейку. Файлы `.doc`/`.xls` старого формата индексируются частично (`.doc` — нет): пересохраните в `.docx`/`.xlsx`.
