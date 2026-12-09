// Общие помощники для функций документов: CORS, ответы, проверка сотрудника.
import { createClient } from 'npm:@supabase/supabase-js@2';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
export const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
export const fail = (error: string, status = 400) => reply({ error }, status);

const claims = (t: string): Record<string, unknown> => {
  const b = atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))));
};
/** Уровень проверки из JWT (токен уже проверен через getUser). */
export function aalOf(t: string): string {
  try { return String(claims(t).aal ?? ''); } catch { return ''; }
}
export function sessionOf(t: string): string {
  try { return String(claims(t).session_id ?? ''); } catch { return ''; }
}

/** Возвращает вызывающего сотрудника (employee/admin, активного) и клиент базы с правами сервиса. */
export async function requireStaff(req: Request) {
  const url = Deno.env.get('SUPABASE_URL')!;
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return { error: fail('Нужно войти', 401) };
  const who = await createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!).auth.getUser(token);
  if (who.error || !who.data.user) return { error: fail('Нужно войти', 401) };
  // 2FA включается секретом REQUIRE_MFA=true; сейчас вход только по паролю.
  if (Deno.env.get('REQUIRE_MFA') === 'true' && aalOf(token) !== 'aal2') return { error: fail('Нужен код двухфакторной защиты. Выйдите и войдите заново.', 403) };
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const me = await db.from('profiles').select('role,active,current_session').eq('id', who.data.user.id).maybeSingle();
  if (!me.data || !me.data.active || !['employee', 'admin'].includes(me.data.role)) return { error: fail('Доступ только для сотрудников', 403) };
  if (me.data.current_session && me.data.current_session !== sessionOf(token)) return { error: fail('Вход выполнен с другого устройства. Войдите заново.', 401) };
  return { user: who.data.user, role: me.data.role as string, db };
}
