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

/** Возвращает вызывающего сотрудника (employee/admin, активного) и клиент базы с правами сервиса. */
export async function requireStaff(req: Request) {
  const url = Deno.env.get('SUPABASE_URL')!;
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return { error: fail('Нужно войти', 401) };
  const who = await createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!).auth.getUser(token);
  if (who.error || !who.data.user) return { error: fail('Нужно войти', 401) };
  const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const me = await db.from('profiles').select('role,active').eq('id', who.data.user.id).maybeSingle();
  if (!me.data || !me.data.active || !['employee', 'admin'].includes(me.data.role)) return { error: fail('Доступ только для сотрудников', 403) };
  return { user: who.data.user, role: me.data.role as string, db };
}
