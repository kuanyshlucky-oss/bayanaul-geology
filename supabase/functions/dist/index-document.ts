// Собрано из исходников командой `python3 bundle.py`. Не править руками: правьте исходные файлы.
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as XLSX from 'npm:xlsx@0.18.5';
import mammoth from 'npm:mammoth@1.8.0';
import JSZip from 'npm:jszip@3.10.1';
import { extractText, getDocumentProxy } from 'npm:unpdf@0.12.1';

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

// ===== _shared/extract.ts =====
// Чтение текста из Excel (все вкладки), Word и PDF для поиска. Работает и в Supabase Edge Functions, и в Deno.
// SheetJS из npm (0.18.5). Новая 0.20.x лежит только на cdn.sheetjs.com, а Supabase при сборке функции туда не ходит.
// Загружать файлы могут только сотрудники, поэтому уязвимости 0.18.5 при чтении чужих файлов здесь приемлемы.

interface Cell { r: string; v: string }
interface Chunk {
  kind: 'row' | 'page' | 'paragraph' | 'table_row' | 'header';
  sheet?: string; cell_ref?: string; page_no?: number; section?: string;
  text: string; idx: string; cells?: Cell[];
}
interface Extracted { chunks: Chunk[]; truncated: boolean; docNumber?: string; docDate?: string }
type Result = ({ ok: true } & Extracted) | { ok: false; reason: 'unsupported' | 'error'; message: string };

const MAX_CHUNKS = 50000;
const MAX_PIECE = 4000;

/* ---------- даты: в индекс добавляется токен dГГГГММДД (так же его строит SQL normalize_search_query) ---------- */
const STEMS = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const pad = (n: number | string) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number) => y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

function findDates(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(\d{1,2})[./](\d{1,2})[./](\d{4})/g)) if (valid(+m[3], +m[2], +m[1])) out.push(`${m[3]}-${pad(m[2])}-${pad(m[1])}`);
  for (const m of text.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) if (valid(+m[1], +m[2], +m[3])) out.push(`${m[1]}-${m[2]}-${m[3]}`);
  for (const m of text.toLowerCase().matchAll(/(\d{1,2})\s+([а-яё]+)\s+(\d{4})/g)) {
    const i = STEMS.findIndex((s) => m[2].startsWith(s));
    if (i >= 0 && valid(+m[3], i + 1, +m[1])) out.push(`${m[3]}-${pad(i + 1)}-${pad(m[1])}`);
  }
  return out;
}
const dateTokens = (text: string) => [...new Set(findDates(text).map((d) => 'd' + d.replaceAll('-', '')))];
/* Суммы пишут с пробелами и запятой («800 000,00»), а ищут слитно («800000»): добавляем слитную запись в индекс. */
function numberTokens(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?<![\d.,])\d{1,3}(?:[\s\u00a0]\d{3})+(?:[.,]\d+)?|(?<![\d.,])\d{4,}[.,]\d+/g)) {
    const flat = m[0].replace(/[\s\u00a0]/g, '').replace(',', '.');
    out.add(flat.split('.')[0]);
    if (flat.includes('.')) out.add(flat.replace('.', ''));
  }
  return [...out];
}
const withIdx = (text: string) => { const t = [...dateTokens(text), ...numberTokens(text)]; return t.length ? `${text} ${t.join(' ')}` : text; };
const mk = (c: Omit<Chunk, 'idx'>): Chunk => ({ ...c, idx: withIdx(c.text) });

/* ---------- Excel: строки со всеми вкладками ---------- */
function excel(bytes: Uint8Array): Extracted {
  const wb = XLSX.read(bytes, { type: 'array', cellDates: true, cellText: true });
  const chunks: Chunk[] = [];
  let truncated = false;
  outer: for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws || !ws['!ref']) continue;
    const range = XLSX.utils.decode_range(ws['!ref']);
    for (let r = range.s.r; r <= range.e.r; r++) {
      const cells: Cell[] = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[addr];
        if (!cell) continue;
        // Даты — всегда полным видом дд.мм.гггг (иначе короткий формат ячейки «3/12/26» не находится по полной дате).
        const v = String(cell.v instanceof Date
          // +12 ч: SheetJS отдаёт полночь со сдвигом на секунды/часовой пояс, округляем до ближайших суток.
          ? new Date(cell.v.getTime() + 12 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('.')
          : cell.w ?? cell.v ?? '').trim();
        if (v) cells.push({ r: addr, v });
      }
      if (!cells.length) continue;
      if (chunks.length >= MAX_CHUNKS) { truncated = true; break outer; }
      chunks.push(mk({ kind: 'row', sheet: name, cell_ref: cells[0].r, text: cells.map((x) => x.v).join(' | '), cells }));
    }
  }
  return { chunks, truncated };
}

/* ---------- Word ---------- */
const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const strip = (s: string) => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

async function word(bytes: Uint8Array): Promise<Extracted> {
  const chunks: Chunk[] = [];
  let truncated = false;
  const { value: html } = await mammoth.convertToHtml({ buffer: bytes } as never);
  let section = '';
  for (const m of html.matchAll(/<(h[1-6]|p|li|tr)\b[^>]*>([\s\S]*?)<\/\1>/g)) {
    if (chunks.length >= MAX_CHUNKS) { truncated = true; break; }
    const tag = m[1];
    if (tag === 'tr') {
      const cells = [...m[2].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g)].map((x) => strip(x[1])).filter(Boolean);
      if (cells.length) chunks.push(mk({ kind: 'table_row', section, text: cells.join(' | ') }));
      continue;
    }
    const text = strip(m[2]);
    if (!text) continue;
    if (tag.startsWith('h')) section = text;
    chunks.push(mk({ kind: 'paragraph', section, text }));
  }
  // Колонтитулы читаем прямо из архива .docx
  try {
    const zip = await JSZip.loadAsync(bytes);
    for (const name of Object.keys(zip.files).filter((n) => /^word\/(header|footer)\d*\.xml$/.test(n))) {
      const xml = await zip.files[name].async('string');
      const text = decode([...xml.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((x) => x[1]).join(' ')).replace(/\s+/g, ' ').trim();
      if (text) chunks.push(mk({ kind: 'header', section: 'Колонтитул', text }));
    }
  } catch { /* колонтитулы необязательны */ }
  return { chunks, truncated };
}

/* ---------- PDF (только с текстовым слоем) ---------- */
async function pdf(bytes: Uint8Array): Promise<Extracted> {
  const doc = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(doc, { mergePages: false });
  const chunks: Chunk[] = [];
  let truncated = false;
  (text as string[]).forEach((page, i) => {
    const t = page.replace(/\s+/g, ' ').trim();
    for (let s = 0; s < t.length; s += MAX_PIECE) {
      if (chunks.length >= MAX_CHUNKS) { truncated = true; return; }
      chunks.push(mk({ kind: 'page', page_no: i + 1, text: t.slice(s, s + MAX_PIECE) }));
    }
  });
  return { chunks, truncated };
}

/* ---------- текст сканов, распознанный в браузере (OCR) ---------- */
function ocrChunks(pages: { page: number; text: string }[]): Chunk[] {
  const chunks: Chunk[] = [];
  for (const p of pages.slice(0, 200)) {
    const t = String(p.text ?? '').replace(/\s+/g, ' ').trim();
    for (let s = 0; s < t.length && chunks.length < MAX_CHUNKS; s += MAX_PIECE) {
      chunks.push(mk({ kind: 'page', page_no: Number(p.page) || 1, text: t.slice(s, s + MAX_PIECE) }));
    }
  }
  return chunks;
}

/* ---------- реквизиты ---------- */
function requisites(chunks: Chunk[]): { docNumber?: string; docDate?: string } {
  const head = chunks.slice(0, 60);
  let docNumber: string | undefined, docDate: string | undefined;
  for (const c of head) {
    docNumber ??= c.text.match(/(?:№|\bNo\.?|\bN\b\.?)\s*(?=[A-Za-zА-Яа-я0-9\-\/.]*\d)([A-Za-zА-Яа-я0-9][A-Za-zА-Яа-я0-9\-\/.]*[A-Za-zА-Яа-я0-9])/)?.[1];
    docDate ??= findDates(c.text)[0];
    if (docNumber && docDate) break;
  }
  return { docNumber, docDate };
}

const isZip = (b: Uint8Array) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b;
const isOle = (b: Uint8Array) => b.length > 8 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
const isPdf = (b: Uint8Array) => b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;

async function extract(fileName: string, bytes: Uint8Array): Promise<Result> {
  const ext = fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  const ok = ext === 'xlsx' || ext === 'xlsm' || ext === 'docx' ? isZip(bytes) : ext === 'xls' ? isOle(bytes) || isZip(bytes) : ext === 'pdf' ? isPdf(bytes) : true;
  if (!ok) return { ok: false, reason: 'error', message: 'Файл повреждён или его содержимое не совпадает с расширением.' };
  try {
    let r: Extracted;
    if (ext === 'xlsx' || ext === 'xls' || ext === 'xlsm') r = excel(bytes);
    else if (ext === 'docx') r = await word(bytes);
    else if (ext === 'pdf') r = await pdf(bytes);
    else return { ok: false, reason: 'unsupported', message: ext === 'doc' ? 'Старый формат .doc: пересохраните в .docx, чтобы работал поиск по тексту.' : 'Этот формат не поддерживается.' };
    return { ok: true, ...r, ...requisites(r.chunks) };
  } catch (e) {
    return { ok: false, reason: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

// ===== index-document/index.ts =====
// Edge Function «index-document»: читает загруженный файл, раскладывает текст по частям и записывает в document_chunks.
// Вызывается сайтом сразу после upload_document: { version_id }. Повторный вызов переиндексирует файл.
// Деплой: supabase functions deploy index-document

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
