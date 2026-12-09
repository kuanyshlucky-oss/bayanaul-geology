import { register } from 'node:module';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
register('./npm-hooks.mjs', import.meta.url);
// Минимальный «Deno» для кода функций
globalThis.Deno = {
  test: (name, fn) => test(name, fn),
  readFile: (u) => readFile(u),
  env: { get: (k) => globalThis.__ENV?.[k] },
  serve: (h) => { globalThis.__handler = h; },
};
