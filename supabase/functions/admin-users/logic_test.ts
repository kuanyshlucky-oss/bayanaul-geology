import nodeAssert from 'node:assert/strict';
const assert = (v: unknown) => nodeAssert.ok(v);
const assertEquals = (a: unknown, b: unknown) => nodeAssert.deepStrictEqual(a, b);
import { genPassword, lastAdminViolation, validateCreate } from './logic.ts';

Deno.test('validateCreate: корректные данные', () => {
  const r = validateCreate({ email: ' Ivan@Mail.KZ ', full_name: 'Иван', role: 'employee', mode: 'password' });
  assert(r.ok);
  if (r.ok) assertEquals(r.value, { email: 'ivan@mail.kz', name: 'Иван', role: 'employee', mode: 'password' });
});
Deno.test('validateCreate: по умолчанию приглашение и роль employee', () => {
  const r = validateCreate({ email: 'a@b.kz', full_name: 'А' });
  assert(r.ok);
  if (r.ok) { assertEquals(r.value.mode, 'invite'); assertEquals(r.value.role, 'employee'); }
});
Deno.test('validateCreate: ошибки', () => {
  assertEquals(validateCreate({ email: 'bad', full_name: 'А' }).ok, false);
  assertEquals(validateCreate({ email: 'a@b.kz', full_name: '' }).ok, false);
  assertEquals(validateCreate({ email: 'a@b.kz', full_name: 'А', role: 'client' }).ok, false);
  assertEquals(validateCreate({ email: 'a@b.kz', full_name: 'А', role: 'superuser' }).ok, false);
});
Deno.test('genPassword: длина, алфавит, разные значения', () => {
  const a = genPassword(), b = genPassword();
  assertEquals(a.length, 14);
  assert(/^[A-HJ-NP-Za-km-z2-9]+$/.test(a));
  assert(a !== b);
});
Deno.test('lastAdminViolation', () => {
  const one = [{ id: 'a', role: 'admin', active: true }, { id: 'e', role: 'employee', active: true }];
  assertEquals(lastAdminViolation(one, 'a', { active: false }), true);
  assertEquals(lastAdminViolation(one, 'a', { role: 'employee' }), true);
  assertEquals(lastAdminViolation(one, 'a', { role: 'admin' }), false);
  assertEquals(lastAdminViolation(one, 'e', { active: false }), false);
  const two = [...one, { id: 'b', role: 'admin', active: true }];
  assertEquals(lastAdminViolation(two, 'a', { active: false }), false);
  const blockedSecond = [one[0], { id: 'b', role: 'admin', active: false }];
  assertEquals(lastAdminViolation(blockedSecond, 'a', { active: false }), true);
});
