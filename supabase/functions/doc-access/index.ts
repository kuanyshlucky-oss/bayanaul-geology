// Edge Function «doc-access»: выдаёт временную ссылку (10 минут) на просмотр или скачивание версии файла и пишет это в журнал.
// Запрос: { version_id, mode: 'view' | 'download' } → { url, file_name, expires_in }
// Деплой: supabase functions deploy doc-access
import { cors, fail, reply, requireStaff } from '../_shared/http.ts';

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
