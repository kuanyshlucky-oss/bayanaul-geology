// Чтение текста из Excel (все вкладки), Word и PDF для поиска. Работает и в Supabase Edge Functions, и в Deno.
// SheetJS из npm (0.18.5). Новая 0.20.x лежит только на cdn.sheetjs.com, а Supabase при сборке функции туда не ходит.
// Загружать файлы могут только сотрудники, поэтому уязвимости 0.18.5 при чтении чужих файлов здесь приемлемы.
import * as XLSX from 'npm:xlsx@0.18.5';
import mammoth from 'npm:mammoth@1.8.0';
import JSZip from 'npm:jszip@3.10.1';
import { extractText, getDocumentProxy } from 'npm:unpdf@0.12.1';

export interface Cell { r: string; v: string }
export interface Chunk {
  kind: 'row' | 'page' | 'paragraph' | 'table_row' | 'header';
  sheet?: string; cell_ref?: string; page_no?: number; section?: string;
  text: string; idx: string; cells?: Cell[];
}
export interface Extracted { chunks: Chunk[]; truncated: boolean; docNumber?: string; docDate?: string }
export type Result = ({ ok: true } & Extracted) | { ok: false; reason: 'unsupported' | 'error'; message: string };

export const MAX_CHUNKS = 50000;
const MAX_PIECE = 4000;

/* ---------- даты: в индекс добавляется токен dГГГГММДД (так же его строит SQL normalize_search_query) ---------- */
const STEMS = ['январ', 'феврал', 'март', 'апрел', 'ма', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'];
const pad = (n: number | string) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number) => y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

export function findDates(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(\d{1,2})[./](\d{1,2})[./](\d{4})/g)) if (valid(+m[3], +m[2], +m[1])) out.push(`${m[3]}-${pad(m[2])}-${pad(m[1])}`);
  for (const m of text.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)) if (valid(+m[1], +m[2], +m[3])) out.push(`${m[1]}-${m[2]}-${m[3]}`);
  for (const m of text.toLowerCase().matchAll(/(\d{1,2})\s+([а-яё]+)\s+(\d{4})/g)) {
    const i = STEMS.findIndex((s) => m[2].startsWith(s));
    if (i >= 0 && valid(+m[3], i + 1, +m[1])) out.push(`${m[3]}-${pad(i + 1)}-${pad(m[1])}`);
  }
  return out;
}
export const dateTokens = (text: string) => [...new Set(findDates(text).map((d) => 'd' + d.replaceAll('-', '')))];
/* Суммы пишут с пробелами и запятой («800 000,00»), а ищут слитно («800000»): добавляем слитную запись в индекс. */
export function numberTokens(text: string): string[] {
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
export function ocrChunks(pages: { page: number; text: string }[]): Chunk[] {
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
export function requisites(chunks: Chunk[]): { docNumber?: string; docDate?: string } {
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

export async function extract(fileName: string, bytes: Uint8Array): Promise<Result> {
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
