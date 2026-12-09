// Edge Function «index-document»: читает загруженный файл, раскладывает текст по частям и записывает в document_chunks.
// Вызывается сайтом сразу после upload_document: { version_id }. Повторный вызов переиндексирует файл.
// Деплой: supabase functions deploy index-document
import { cors, fail, reply, requireStaff } from '../_shared/http.ts';
import { extract, ocrChunks, requisites } from '../_shared/extract.ts';

const MAX_BYTES = 50 * 1024 * 1024;
const BATCH = 500;
const STALE_MS = 10 * 60 * 1000;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('Метод не поддерживается', 405);
  const auth = await requireStaff(req);
  if (auth.error) return auth.error;
  const { db, user } = auth;

  let body: { version_id?: string; ocr_pages?: { page: number; text: string }[] };
  try { body = await req.json(); } catch { return fail('Неверный запрос'); }
  const vid = body.version_id;
  if (!vid || !/^[0-9a-f-]{36}$/i.test(vid)) return fail('Не указана версия файла');

  const { data: v } = await db.from('document_versions')
    .select('id,document_id,storage_path,file_name,size_bytes,index_status,index_started,sha256').eq('id', vid).maybeSingle();
  if (!v) return fail('Версия не найдена', 404);
  // «indexing» старше 10 минут — функцию прервали (таймаут, сбой): разрешаем начать заново.
  const fresh = v.index_started && Date.now() - new Date(v.index_started).getTime() < STALE_MS;
  if (v.index_status === 'indexing' && fresh) return reply({ status: 'indexing' });

  const setStatus = (patch: Record<string, unknown>) => db.from('document_versions').update(patch).eq('id', vid);
  await setStatus({ index_status: 'indexing', index_error: null, index_started: new Date().toISOString() });

  try {
    const file = await db.storage.from('documents').download(v.storage_path);
    if (file.error || !file.data) throw new Error('Файл не найден в хранилище');
    if (file.data.size > MAX_BYTES) throw new Error('Файл больше 50 МБ');
    const bytes = new Uint8Array(await file.data.arrayBuffer());
    // Контрольная сумма файла: защита от подмены и поиск повторов.
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map((b) => b.toString(16).padStart(2, '0')).join('');
    if (v.sha256 && v.sha256 !== sha) {
      await db.from('audit_log').insert({ user_id: user!.id, action: 'doc.integrity_mismatch', target: v.document_id, details: { version: vid, expected: v.sha256, actual: sha } });
      throw new Error('Контрольная сумма файла не совпала: файл повреждён или изменён. Загрузите его заново.');
    }
    if (!v.sha256) await setStatus({ sha256: sha });
    const same = await db.from('document_versions')
      .select('document_id,documents!document_versions_document_id_fkey(title,deleted_at)').eq('sha256', sha).neq('id', vid).limit(5);
    const duplicates = (same.data ?? [])
      .map((x: { document_id: string; documents: { title: string; deleted_at: string | null } | { title: string; deleted_at: string | null }[] | null }) => ({ id: x.document_id, d: Array.isArray(x.documents) ? x.documents[0] : x.documents }))
      .filter((x) => x.d && !x.d.deleted_at && x.id !== v.document_id)
      .map((x) => ({ document_id: x.id, title: x.d!.title }));
    let res = await extract(v.file_name, bytes);
    // Скан без текстового слоя: берём текст, распознанный в браузере.
    if (res.ok && res.chunks.length === 0 && Array.isArray(body.ocr_pages) && body.ocr_pages.length) {
      const chunks = ocrChunks(body.ocr_pages);
      if (chunks.length) res = { ok: true, chunks, truncated: false, ...requisites(chunks) };
    }

    if (!res.ok) {
      await setStatus({ index_status: res.reason === 'unsupported' ? 'unsupported' : 'error', index_error: res.message, indexed_at: new Date().toISOString() });
      return reply({ status: res.reason, message: res.message, duplicates });
    }

    // Старый индекс этой версии заменяем целиком.
    const del = await db.from('document_chunks').delete().eq('version_id', vid);
    if (del.error) throw del.error;
    for (let i = 0; i < res.chunks.length; i += BATCH) {
      const rows = res.chunks.slice(i, i + BATCH).map((c) => ({
        version_id: vid, kind: c.kind, sheet: c.sheet ?? null, cell_ref: c.cell_ref ?? null,
        page_no: c.page_no ?? null, section: c.section ?? null, text: c.text, idx: c.idx, cells: c.cells ?? null,
      }));
      const ins = await db.from('document_chunks').insert(rows);
      if (ins.error) throw ins.error;
    }

    // Реквизиты подставляем только туда, где сотрудник их не заполнил.
    const doc = await db.from('documents').select('doc_number,doc_date,current_version_id').eq('id', v.document_id).maybeSingle();
    if (doc.data && doc.data.current_version_id === vid) {
      const patch: Record<string, unknown> = {};
      if (!doc.data.doc_number && res.docNumber) patch.doc_number = res.docNumber;
      if (!doc.data.doc_date && res.docDate) patch.doc_date = res.docDate;
      if (Object.keys(patch).length) await db.from('documents').update(patch).eq('id', v.document_id);
    }

    await setStatus({ index_status: 'done', indexed_at: new Date().toISOString() });
    await db.from('audit_log').insert({ user_id: user!.id, action: 'doc.index', target: v.document_id, details: { version: vid, chunks: res.chunks.length, truncated: res.truncated } });
    return reply({ status: 'done', duplicates, chunks: res.chunks.length, truncated: res.truncated, docNumber: res.docNumber ?? null, docDate: res.docDate ?? null });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await setStatus({ index_status: 'error', index_error: message.slice(0, 500) });
    return fail('Не удалось прочитать файл: ' + message, 500);
  }
});
