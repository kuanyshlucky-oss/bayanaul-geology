import { S, reset } from './fake-supabase.mjs';
export { S, reset };
export const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
export const jwt = (claims) => `${b64({ alg: 'HS256' })}.${b64(claims)}.sig`;
export function env(extra = {}) {
  globalThis.__ENV = { SUPABASE_URL: 'http://x', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc', SITE_URL: 'https://site.kz/', ...extra };
}
/** Регистрирует пользователя и возвращает токен. */
export function login(id, { role = 'employee', active = true, session = null, aal = 'aal1', name = id } = {}) {
  const token = jwt({ sub: id, aal, session_id: session ?? 's-' + id });
  S.tokens[token] = { id, email: id + '@x.kz' };
  S.tables.profiles = S.tables.profiles.filter((p) => p.id !== id);
  S.tables.profiles.push({ id, role, active, current_session: session, full_name: name });
  return token;
}
const loaded = {};
/** Загружает обработчик функции (index.ts) один раз и возвращает его. */
export async function handlerOf(rel) {
  if (!loaded[rel]) {
    globalThis.__handler = null;
    await import(new URL(`../../supabase/functions/${rel}`, import.meta.url).href);
    loaded[rel] = globalThis.__handler;
  }
  return loaded[rel];
}
export const call = (h, body, token, { method = 'POST', raw } = {}) =>
  h(new Request('http://f/', { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' }, body: method === 'POST' ? (raw ?? JSON.stringify(body)) : undefined }));
// status: поле status из тела (у index-document это 'done'/'error'…), иначе HTTP-код; http — всегда HTTP-код
export const json = async (res) => { const b = await res.json().catch(() => ({})); return { ...b, http: res.status, status: b.status ?? res.status }; };
