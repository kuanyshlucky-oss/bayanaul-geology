// Собрано из исходников командой `python3 bundle.py`. Не править руками: правьте исходные файлы.
import { createClient } from 'npm:@supabase/supabase-js@2';

// ===== admin-users/logic.ts =====
// Чистая логика админки аккаунтов (без обращений к сети): её легко проверять тестами.
const ROLES = ['employee', 'admin'] as const;
type Role = typeof ROLES[number];

interface Member { id: string; role: string; active: boolean }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateCreate(b: Record<string, unknown>):
  { ok: true; value: { email: string; name: string; role: Role; mode: 'invite' | 'password' } } | { ok: false; error: string } {
  const email = String(b.email ?? '').trim().toLowerCase();
  const name = String(b.full_name ?? '').trim();
  const role = String(b.role ?? 'employee');
  const mode = b.mode === 'password' ? 'password' : 'invite';
  if (!EMAIL.test(email)) return { ok: false, error: 'Проверьте адрес email.' };
  if (!name || name.length > 120) return { ok: false, error: 'Укажите имя (до 120 символов).' };
  if (!(ROLES as readonly string[]).includes(role)) return { ok: false, error: 'Неизвестная роль.' };
  return { ok: true, value: { email, name, role: role as Role, mode } };
}

/** Временный пароль без похожих символов (0/O, 1/l/I). */
function genPassword(len = 14): string {
  const set = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => set[n % set.length]).join('');
}

/** Остался бы системе хоть один активный админ после изменения? */
function lastAdminViolation(members: Member[], targetId: string, change: { role?: string; active?: boolean }): boolean {
  const target = members.find((m) => m.id === targetId);
  if (!target || target.role !== 'admin' || !target.active) return false;
  const loses = (change.role !== undefined && change.role !== 'admin') || change.active === false;
  if (!loses) return false;
  return !members.some((m) => m.id !== targetId && m.role === 'admin' && m.active);
}

// ===== admin-users/index.ts =====
// Edge Function «admin-users»: создание и управление аккаунтами сотрудников. Только для роли admin.
// Деплой: supabase functions deploy admin-users
// Секреты: supabase secrets set SITE_URL=https://ваш-сайт   (SUPABASE_URL, ключи Supabase подставляет сам)

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (error: string, status = 400) => reply({ error }, status);
const claims = (t: string): Record<string, unknown> => {
  const b = atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))));
};
/** Уровень проверки из JWT (токен уже проверен через getUser). */
const sessionOf = (t: string): string => {
  try { return String(claims(t).session_id ?? ''); } catch { return ''; }
};
const aalOf = (t: string): string => {
  try { return String(claims(t).aal ?? ''); } catch { return ''; }
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('Метод не поддерживается', 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const site = Deno.env.get('SITE_URL') ?? undefined;

  // 1. Кто вызывает: проверяем токен и роль в базе.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return fail('Нужно войти', 401);
  const who = await createClient(url, anon).auth.getUser(token);
  const caller = who.data.user;
  if (who.error || !caller) return fail('Нужно войти', 401);

  // 1б. Сессия должна быть подтверждена кодом двухфакторной защиты (aal2).
  // Проверка включается секретом REQUIRE_MFA=true; сейчас вход только по паролю.
  if (Deno.env.get('REQUIRE_MFA') === 'true' && aalOf(token) !== 'aal2') return fail('Нужен код двухфакторной защиты. Выйдите и войдите заново.', 403);

  const db = createClient(url, service, { auth: { persistSession: false } });
  const me = await db.from('profiles').select('role,active,current_session').eq('id', caller.id).maybeSingle();
  if (!me.data || me.data.role !== 'admin' || !me.data.active) return fail('Доступ только для руководства', 403);
  if (me.data.current_session && me.data.current_session !== sessionOf(token)) return fail('Вход выполнен с другого устройства. Войдите заново.', 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail('Неверный запрос'); }

  const log = (action: string, target: string | null, details: unknown = null) =>
    db.from('audit_log').insert({ user_id: caller.id, action, target, details });

  const staff = async (): Promise<Member[]> => {
    const { data } = await db.from('profiles').select('id,role,active').in('role', ['employee', 'admin']);
    return (data ?? []) as Member[];
  };

  try {
    switch (body.action) {
      case 'list': {
        const { data: profiles, error } = await db.from('profiles')
          .select('id,full_name,phone,role,active,created_at').in('role', ['employee', 'admin']).order('created_at');
        if (error) throw error;
        const users = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const byId = new Map((users.data?.users ?? []).map((u) => [u.id, u]));
        return reply({
          me: caller.id,
          users: (profiles ?? []).map((p) => ({
            ...p, email: byId.get(p.id)?.email ?? '', last_sign_in_at: byId.get(p.id)?.last_sign_in_at ?? null,
          })),
        });
      }

      case 'create': {
        const v = validateCreate(body);
        if (!v.ok) return fail(v.error);
        const { email, name, role, mode } = v.value;
        let id: string | undefined;
        let tempPassword: string | undefined;

        if (mode === 'invite') {
          const r = await db.auth.admin.inviteUserByEmail(email, { data: { full_name: name }, redirectTo: site });
          if (r.error && !/already|registered/i.test(r.error.message)) return fail('Не удалось отправить приглашение: ' + r.error.message);
          id = r.data?.user?.id;
        } else {
          const given = String(body.password ?? '');
          if (given && (given.length < 8 || given.length > 72)) return fail('Пароль: от 8 до 72 символов.');
          tempPassword = given || genPassword();
          const r = await db.auth.admin.createUser({ email, password: tempPassword, email_confirm: true, user_metadata: { full_name: name, must_change_password: true } });
          if (r.error && !/already|registered/i.test(r.error.message)) return fail('Не удалось создать аккаунт: ' + r.error.message);
          id = r.data?.user?.id;
        }
        if (!id) {
          // Email уже есть (например, клиент зарегистрировался сам): повышаем существующий аккаунт до сотрудника.
          const all = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
          id = all.data?.users.find((u) => u.email?.toLowerCase() === email)?.id;
          tempPassword = undefined;
          if (!id) return fail('Не удалось найти аккаунт с таким email.');
        }
        if (lastAdminViolation(await staff(), id, { role, active: true })) return fail('Нельзя понизить последнего администратора.');
        const up = await db.from('profiles').upsert({ id, full_name: name, role, active: true });
        if (up.error) throw up.error;
        await log('user.create', id, { email, role, mode });
        return reply({ ok: true, id, tempPassword });
      }

      case 'setRole': {
        const id = String(body.id ?? ''), role = String(body.role ?? '');
        if (!['employee', 'admin'].includes(role)) return fail('Неизвестная роль.');
        if (lastAdminViolation(await staff(), id, { role })) return fail('Нельзя убрать последнего администратора.');
        const r = await db.from('profiles').update({ role }).eq('id', id).select('id');
        if (r.error) throw r.error;
        if (!r.data?.length) return fail('Сотрудник не найден.', 404);
        await log('user.role', id, { role });
        return reply({ ok: true });
      }

      case 'setActive': {
        const id = String(body.id ?? ''), active = body.active === true;
        if (id === caller.id && !active) return fail('Нельзя заблокировать самого себя.');
        if (lastAdminViolation(await staff(), id, { active })) return fail('Нельзя заблокировать последнего администратора.');
        const r = await db.from('profiles').update({ active }).eq('id', id).select('id');
        if (r.error) throw r.error;
        if (!r.data?.length) return fail('Сотрудник не найден.', 404);
        const ban = await db.auth.admin.updateUserById(id, { ban_duration: active ? 'none' : '876000h' });
        if (ban.error) throw ban.error;
        await log(active ? 'user.unblock' : 'user.block', id);
        return reply({ ok: true });
      }

      case 'resetPassword': {
        const email = String(body.email ?? '').trim().toLowerCase();
        if (!email) return fail('Не указан email.');
        const r = await db.auth.resetPasswordForEmail(email, { redirectTo: site });
        if (r.error) return fail('Не удалось отправить письмо: ' + r.error.message);
        await log('user.reset_password', null, { email });
        return reply({ ok: true });
      }

      case 'setTempPassword': {
        // Новый временный пароль без отправки письма (у Supabase строгий лимит писем в час).
        const id = String(body.id ?? '');
        if (!id) return fail('Не указан сотрудник.');
        const pw = genPassword();
        const r = await db.auth.admin.updateUserById(id, { password: pw, user_metadata: { must_change_password: true } });
        if (r.error) return fail('Не удалось выдать пароль: ' + r.error.message);
        await log('user.temp_password', id);
        return reply({ ok: true, tempPassword: pw });
      }

      case 'resetMfa': {
        const id = String(body.id ?? '');
        if (!id) return fail('Не указан сотрудник.');
        const f = await db.auth.admin.mfa.listFactors({ userId: id });
        if (f.error) return fail('Не удалось получить факторы: ' + f.error.message);
        for (const x of f.data.factors) {
          const d = await db.auth.admin.mfa.deleteFactor({ id: x.id, userId: id });
          if (d.error) return fail('Не удалось сбросить: ' + d.error.message);
        }
        await log('user.mfa_reset', id);
        return reply({ ok: true });
      }

      case 'purgeTrash': {
        // Окончательно удаляет из корзины документы старше N дней вместе с файлами. Журнал остаётся.
        const days = Math.max(7, Math.min(3650, Number(body.days ?? 30) || 30));
        const cutoff = new Date(Date.now() - days * 86400000).toISOString();
        const old = await db.from('documents').select('id,title').not('deleted_at', 'is', null).lt('deleted_at', cutoff);
        if (old.error) return fail('Не удалось прочитать корзину: ' + old.error.message);
        let docs = 0, files = 0;
        for (const d of old.data ?? []) {
          const vs = await db.from('document_versions').select('storage_path').eq('document_id', d.id);
          const paths = (vs.data ?? []).map((x: { storage_path: string }) => x.storage_path).filter(Boolean);
          if (paths.length) {
            const rm = await db.storage.from('documents').remove(paths);
            if (rm.error) return fail('Не удалось удалить файлы: ' + rm.error.message);
            files += paths.length;
          }
          const del = await db.from('documents').delete().eq('id', d.id);
          if (del.error) return fail('Не удалось удалить запись: ' + del.error.message);
          docs++;
          await log('doc.purge', d.id, { title: d.title, files: paths.length, older_than_days: days });
        }
        return reply({ ok: true, docs, files });
      }

      default:
        return fail('Неизвестное действие');
    }
  } catch (e) {
    console.error('admin-users:', e);
    return fail('Ошибка сервера. Попробуйте ещё раз.', 500);
  }
});
