// Поднимает настоящий Postgres (PGlite), имитирует служебные части Supabase (auth, storage, роли, pg_cron)
// и применяет миграции 001–021 по порядку. Дальше тесты ходят в базу от имени разных пользователей.
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS = join(here, '..', '..', 'supabase', 'migrations');

const STUBS = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions; create schema storage; create schema cron;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create table cron.job (jobid serial, jobname text);
create function cron.schedule(n text, s text, c text) returns int language sql as $$ insert into cron.job(jobname) values (n) returning jobid $$;
grant usage on schema auth, extensions, storage to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
grant select, insert on storage.objects to authenticated;
grant select on storage.buckets to authenticated;
grant all on storage.objects to service_role;
`;

// Обычный проект Supabase выдаёт anon/authenticated/service_role права на новые таблицы автоматически
// (если в настройках проекта не снята галочка «Grant API access to new tables automatically»).
const AUTO_GRANT = `
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export async function migratedDb(upTo = 99, { autoGrant = true } = {}) {
  const db = new PGlite({ extensions: { pg_trgm } });
  await db.waitReady;
  await db.exec(STUBS);
  if (autoGrant) await db.exec(AUTO_GRANT);
  const files = readdirSync(MIGRATIONS).filter((f) => /^\d+.*\.sql$/.test(f)).sort();
  for (const f of files) {
    if (parseInt(f, 10) > upTo) break;
    // pg_cron в PGlite нет — вместо него заглушка cron.* выше
    const sql = readFileSync(join(MIGRATIONS, f), 'utf8').replace(/create extension if not exists pg_cron[^;]*;/i, '');
    try { await db.exec(sql); } catch (e) { e.message = `Миграция ${f}: ${e.message}`; throw e; }
  }
  return db;
}

/** Выполнить запрос от имени пользователя: роль, JWT-claims (sub, aal, session_id). */
export async function as(db, who, sql, params = []) {
  const claims = who && who.sub ? JSON.stringify({ aal: 'aal2', session_id: null, ...who }) : '';
  const role = who?.role || (who?.sub ? 'authenticated' : 'anon');
  await db.exec(`reset role; select set_config('request.jwt.claims', '${claims.replace(/'/g, "''")}', false); set role ${role};`);
  try { return await db.query(sql, params); } finally { await db.exec('reset role;'); }
}

export async function addUser(db, id, email, role = 'client', full = null) {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1,$2,$3)`, [id, email, JSON.stringify({ full_name: full || email })]);
  if (role !== 'client') {
    // первого админа руководство назначает вручную, поэтому роль ставим от суперпользователя
    await db.query(`update public.profiles set role=$2 where id=$1`, [id, role]);
  }
}
