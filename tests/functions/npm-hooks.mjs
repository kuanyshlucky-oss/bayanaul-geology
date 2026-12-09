// Загрузчик: «npm:пакет@версия» → «пакет»; клиент Supabase подменяется на тестовый (в памяти).
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
export async function resolve(specifier, context, next) {
  if (specifier.startsWith('npm:')) {
    const bare = specifier.slice(4).replace(/^(@?[^@/]+(?:\/[^@/]+)?)@[^/]*/, '$1');
    if (bare === '@supabase/supabase-js') return { url: pathToFileURL(join(here, 'fake-supabase.mjs')).href, shortCircuit: true };
    return next(bare, { ...context, parentURL: pathToFileURL(join(here, '..', 'x.mjs')).href });
  }
  return next(specifier, context);
}
