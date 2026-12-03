// Чистая логика админки аккаунтов (без обращений к сети): её легко проверять тестами.
export const ROLES = ['employee', 'admin'] as const;
export type Role = typeof ROLES[number];

export interface Member { id: string; role: string; active: boolean }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateCreate(b: Record<string, unknown>):
  { ok: true; value: { email: string; name: string; role: Role; mode: 'invite' | 'password' } } | { ok: false; error: string } {
  const email = String(b.email ?? '').trim().toLowerCase();
  const name = String(b.full_name ?? '').trim();
  const role = String(b.role ?? 'employee');
  const mode = b.mode === 'password' ? 'password' : 'invite';
  if (!EMAIL.test(email)) return { ok: false, error: 'Проверьте адрес email.' };
  if (!name || name.length > 120) return { ok: false, error: 'Укажите имя (до 120 символов).' };
  if (!(ROLES as readonly string[]).includes(role)) return { ok: false, error: 'Неизвестная роль.' };
  return { ok: true, value: { email, name, role: role as Role, mode } };
}

/** Временный пароль без похожих символов (0/O, 1/l/I). */
export function genPassword(len = 14): string {
  const set = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => set[n % set.length]).join('');
}

/** Остался бы системе хоть один активный админ после изменения? */
export function lastAdminViolation(members: Member[], targetId: string, change: { role?: string; active?: boolean }): boolean {
  const target = members.find((m) => m.id === targetId);
  if (!target || target.role !== 'admin' || !target.active) return false;
  const loses = (change.role !== undefined && change.role !== 'admin') || change.active === false;
  if (!loses) return false;
  return !members.some((m) => m.id !== targetId && m.role === 'admin' && m.active);
}
