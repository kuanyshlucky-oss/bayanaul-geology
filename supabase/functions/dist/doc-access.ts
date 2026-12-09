// Собрано из исходников командой `python3 bundle.py`. Не править руками: правьте исходные файлы.
import { createClient } from 'npm:@supabase/supabase-js@2';

// ===== _shared/http.ts =====
// Общие помощники для функций документов: CORS, ответы, проверка сотрудника.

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
function aalOf(t: string): string {
  try { return String(claims(t).aal ?? ''); } catch { return ''; }
}
function sessionOf(t: string): string {
  try { return String(claims(t).session_id ?? ''); } catch { return ''; }
}

/** Возвращает вызывающего сотрудника (employee/admin, активного) и клиент базы с правами сервиса. */
async function requireStaff(req: Request) {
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

// ===== doc-access/index.ts =====
// Edge Function «doc-access»: выдаёт временную ссылку (10 минут) на просмотр или скачивание версии файла и пишет это в журнал.
// Запрос: { version_id, mode: 'view' | 'download' } → { url, file_name, expires_in }
// Деплой: supabase functions deploy doc-access

const TTL = 600;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('Метод не поддерживается', 405);
  const auth = await requireStaff(req);
  if (auth.error) return auth.error;
  const { db, user, role } = auth;

  let body: { version_id?: string; mode?: string };
  try { body = await req.json(); } catch { return fail('Неверный запрос'); }
  const mode = body.mode === 'download' ? 'download' : 'view';
  if (!body.version_id || !/^[0-9a-f-]{36}$/i.test(body.version_id)) return fail('Не указана версия файла');

  const { data: v } = await db.from('document_versions')
    .select('id,document_id,storage_path,file_name,documents!document_versions_document_id_fkey(deleted_at,title)').eq('id', body.version_id).maybeSingle();
  if (!v) return fail('Версия не найдена', 404);
  const doc = Array.isArray(v.documents) ? v.documents[0] : v.documents;
  if (doc?.deleted_at && role !== 'admin') return fail('Документ удалён', 404);

  const signed = await db.storage.from('documents').createSignedUrl(v.storage_path, TTL, mode === 'download' ? { download: v.file_name } : undefined);
  if (signed.error || !signed.data) return fail('Не удалось получить файл', 500);

  await db.from('audit_log').insert({ user_id: user!.id, action: mode === 'download' ? 'doc.download' : 'doc.view', target: v.document_id, details: { version: v.id, file: v.file_name } });
  return reply({ url: signed.data.signedUrl, file_name: v.file_name, expires_in: TTL });
});
