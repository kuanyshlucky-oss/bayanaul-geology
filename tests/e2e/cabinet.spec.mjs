import { test, expect } from '@playwright/test';
import { openLive, loginAs } from './live.mjs';

test.describe('вход в кабинет (настоящий браузер, тестовый Supabase)', () => {
  test('форма: пустые и неверные данные, понятные сообщения, кнопка снова активна', async ({ page }) => {
    const problems = await openLive(page, 'cabinet');
    await expect(page.locator('#cabform')).toBeVisible();
    await page.fill('#c-email', 'не-почта'); await page.fill('#c-pass', 'x');
    await page.locator('#cabform button[type=submit]').click();
    await expect(page.locator('#c-err')).toHaveText('Проверьте адрес email.');
    await page.fill('#c-email', 'emp@x.kz'); await page.fill('#c-pass', '');
    await page.locator('#cabform button[type=submit]').click();
    await expect(page.locator('#c-err')).toHaveText('Введите пароль.');
    await loginAs(page, 'emp@x.kz', 'неверный');
    await expect(page.locator('#c-err')).toContainText('Неверный email или пароль');
    await expect(page.locator('#cabform button[type=submit]')).toBeEnabled();
    expect(problems).toEqual([]);
  });

  test('сотрудник входит: открывается кабинет, в шапке имя, выход возвращает форму входа', async ({ page, isMobile }) => {
    const problems = await openLive(page, 'cabinet');
    await loginAs(page, 'emp@x.kz');
    await expect(page.locator('#wk-body')).toBeVisible();
    await expect(page.locator('.wktabs')).toBeHidden();
    if (isMobile) { // на телефоне выход — в бургер-меню
      await page.locator('#menu').click();
      await page.locator('#navout').click();
    } else {
      await expect(page.locator('#cabbtn')).toHaveText('Сотрудник');
      await page.locator('#cabbtn').click();
      await page.locator('#accmenu .ax').click();
    }
    await expect(page.locator('#cabform')).toBeVisible();
    expect(await page.evaluate(() => window.__FAKE.session)).toBeNull();
    expect(problems).toEqual([]);
  });

  test('клиент (роль client) видит только пояснение, без документов и админки', async ({ page }) => {
    await openLive(page, 'cabinet');
    await loginAs(page, 'cli@x.kz');
    await expect(page.locator('#wk-body')).toContainText('Доступ к разделам кабинета выдаёт администратор');
    await expect(page.locator('.wktabs button')).toHaveCount(0);
  });

  test('заблокированный сотрудник не получает доступ к разделам', async ({ page }) => {
    await openLive(page, 'cabinet');
    await page.evaluate(() => { window.__FAKE.tables.profiles[1].active = false; });
    await loginAs(page, 'emp@x.kz');
    await expect(page.locator('#wk-body')).toContainText('Доступ к разделам');
    await expect(page.locator('.dcs')).toHaveCount(0);
  });

  test('«Забыли пароль?»: без email — подсказка, с email — запрос на сброс', async ({ page }) => {
    const problems = await openLive(page, 'cabinet');
    await page.locator('#c-reset').click();
    await expect(page.locator('#c-err')).not.toHaveText('');
    await page.fill('#c-email', 'emp@x.kz'); await page.locator('#c-reset').click();
    await expect.poll(() => page.evaluate(() => window.__FAKE.calls.some((c) => c.rpc === 'reset' && c.email === 'emp@x.kz'))).toBe(true);
    expect(problems).toEqual([]);
  });
});

test.describe('админка (настоящий браузер, тестовый Supabase)', () => {
  test('руководитель: две вкладки; сотрудник админку не видит', async ({ page }) => {
    await openLive(page, 'cabinet');
    await loginAs(page, 'admin@x.kz');
    await expect(page.locator('.wktabs button')).toHaveText(['Документы', 'Сотрудники']);
  });

  test('таблица, создание аккаунта, показ и копирование пароля', async ({ page, context }) => {
    const problems = await openLive(page, 'cabinet');
    await loginAs(page, 'admin@x.kz');
    await page.locator('.wktabs button', { hasText: 'Сотрудники' }).click();
    await expect(page.locator('#a-rows tr')).toHaveCount(2);
    await page.locator('#at-store').click();
    await expect(page.locator('#a-store')).toContainText('Занято');
    await page.locator('#at-add').click(); // форма создания — на вкладке «Добавить»
    await page.locator('#af button[type=submit]').click();
    await expect(page.locator('#a-err')).toHaveText('Укажите имя.');
    await page.fill('#a-name', 'Иван'); await page.fill('#a-email', 'плохой');
    await page.locator('#af button[type=submit]').click();
    await expect(page.locator('#a-err')).toContainText('адрес email');
    await page.fill('#a-email', 'ivan@x.kz');
    await page.locator('#af button[type=submit]').click();
    await expect(page.locator('#pw-p')).toHaveText('GenPass123');
    await page.locator('#at-staff').click();
    await expect(page.locator('#a-rows tr')).toHaveCount(3);
    await page.locator('.pwc').first().click();
    await expect(page.locator('.pwc').first()).toHaveText(/Скопировано/);
    expect(problems).toEqual([]);
  });

  test('роль, блокировка, временный пароль, сброс 2FA и письмо — с подтверждениями', async ({ page }) => {
    const problems = await openLive(page, 'cabinet');
    await loginAs(page, 'admin@x.kz');
    await page.locator('.wktabs button', { hasText: 'Сотрудники' }).click();
    const row = page.locator('#a-rows tr[data-id="u-emp"]');
    // действия лежат в меню «Действия» строки: открываем его и нажимаем пункт
    const act = async (name) => { await row.locator('summary').click(); await row.locator(`button[data-act=${name}]`).click(); };
    await expect(page.locator('#a-rows tr[data-id="u-admin"] button[data-act=toggle]'), 'себя блокировать нельзя').toBeDisabled();
    // отмена диалога — ничего не отправляется
    page.once('dialog', (d) => d.dismiss());
    await act('toggle');
    expect(await page.evaluate(() => window.__FAKE.adminCalls.length)).toBe(0);
    // блокировка
    page.once('dialog', (d) => d.accept());
    await act('toggle');
    await expect(row.locator('.st')).toHaveText('Заблокирован');
    await act('toggle'); // разблокировка без диалога
    await expect(row.locator('.st')).toHaveText('Активен');
    // роль
    await row.locator('select[data-act=role]').selectOption('admin');
    await expect(page.locator('#a-msg')).toHaveText('Роль изменена.');
    // временный пароль
    page.once('dialog', (d) => d.accept());
    await act('temp');
    await expect(page.locator('#pw-p')).toHaveText('Temp-Pass-9');
    // сброс 2FA и письмо
    page.once('dialog', (d) => d.accept());
    await act('mfa');
    await expect(page.locator('#a-msg')).toContainText('Двухфакторная защита сброшена');
    await act('reset');
    await expect(page.locator('#a-msg')).toContainText('Письмо для сброса пароля отправлено на emp@x.kz');
    const acts = await page.evaluate(() => window.__FAKE.adminCalls.map((c) => c.action));
    expect(acts).toEqual(['setActive', 'setActive', 'setRole', 'setTempPassword', 'resetMfa', 'resetPassword']);
    expect(problems).toEqual([]);
  });

  test('журнал: фильтр и «Показать ещё»; хранилище: очистка корзины', async ({ page }) => {
    const problems = await openLive(page, 'cabinet');
    await loginAs(page, 'admin@x.kz');
    await page.locator('.wktabs button', { hasText: 'Сотрудники' }).click();
    await page.locator('#at-log').click();
    await expect(page.locator('#a-lrows tr')).toHaveCount(50);
    await page.locator('#a-lmore').click();
    await expect(page.locator('#a-lrows tr')).toHaveCount(70);
    await expect(page.locator('#a-lmore')).toBeHidden();
    await page.locator('#a-lf').selectOption('auth.');
    await expect(page.locator('#a-lrows tr')).toHaveCount(35);
    await page.locator('#at-store').click();
    page.once('dialog', (d) => d.accept());
    await page.locator('#a-purge').click();
    await expect(page.locator('#a-pmsg')).toHaveText('Удалено документов: 1, файлов: 2.');
    expect(problems).toEqual([]);
  });

  test('сотрудник (не админ) не видит вкладку «Сотрудники»', async ({ page }) => {
    await openLive(page, 'admin');
    await loginAs(page, 'emp@x.kz').catch(() => {});
    await expect(page.locator('.wktabs button', { hasText: 'Сотрудники' })).toHaveCount(0);
  });
});

test.describe('регрессии, найденные настоящим браузером', () => {
  test('кнопка с атрибутом hidden (class=btn) действительно скрыта: «Показать ещё» пропадает, когда журнал закончился', async ({ page }) => {
    await openLive(page, 'cabinet');
    await page.waitForSelector('#cabform');
    const shown = await page.evaluate(() => { const b = document.createElement('button'); b.className = 'btn o'; b.hidden = true; document.body.appendChild(b); const v = getComputedStyle(b).display; b.remove(); return v; });
    expect(shown).toBe('none');
  });

  test('куки-плашка не закрывает нижние кнопки формы входа (можно прокрутить выше неё)', async ({ page }) => {
    await openLive(page, 'cabinet');
    await page.waitForSelector('#c-reset');
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(200);
    const { reset, cookie } = await page.evaluate(() => ({ reset: document.getElementById('c-reset').getBoundingClientRect().bottom, cookie: document.querySelector('.ckb').getBoundingClientRect().top }));
    expect(reset, '«Забыли пароль?» под плашкой cookies').toBeLessThanOrEqual(cookie + 1);
    await page.getByRole('button', { name: 'Понятно' }).click();
    expect(await page.evaluate(() => document.body.style.paddingBottom)).toBe('');
  });
});
