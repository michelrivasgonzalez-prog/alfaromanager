export type SessionClock = { start: number; last: number };

export function sessionIsValid(clock: SessionClock | null | undefined, role: string | undefined, now = Date.now()): boolean {
  if (!clock || !["admin", "duena", "dependiente"].includes(role ?? "")) return false;
  const { start, last } = clock;
  if (!Number.isFinite(start) || !Number.isFinite(last) || start <= 0 || last < start || now < last) return false;
  const idle = (role === "dependiente" ? 60 : 30) * 60_000;
  const max = (role === "dependiente" ? 24 : 12) * 60 * 60_000;
  return now - last < idle && now - start < max;
}
