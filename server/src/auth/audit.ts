// Registro de eventos de segurança (em memória, desde o início do processo) e freio de tentativas de login.
import type { SecurityEvent } from '../../../shared/types.ts';

export const STARTED_AT = Date.now();
const MAX_EVENTS = 100;
const events: SecurityEvent[] = [];

export function audit(kind: SecurityEvent['kind'], detail: string): void {
  events.unshift({ ts: Date.now(), kind, detail: detail.slice(0, 200) });
  if (events.length > MAX_EVENTS) events.length = MAX_EVENTS;
}

export const recentEvents = (limit = 50): SecurityEvent[] => events.slice(0, limit);

// ---------- Freio de login: N senhas erradas por origem dentro da janela bloqueiam novas tentativas ----------
export const LOGIN_MAX_FAILURES = 10;
export const LOGIN_WINDOW_MS = 10 * 60_000;
const failures = new Map<string, number[]>();

const recentFailures = (origin: string, now: number): number[] =>
  (failures.get(origin) ?? []).filter((t) => now - t < LOGIN_WINDOW_MS);

/** true se a origem ainda pode tentar login. */
export function loginAllowed(origin: string, now = Date.now()): boolean {
  return recentFailures(origin, now).length < LOGIN_MAX_FAILURES;
}

export function loginFailed(origin: string, now = Date.now()): void {
  failures.set(origin, [...recentFailures(origin, now), now]);
  if (failures.size > 5000) for (const [k, v] of failures) if (!v.some((t) => now - t < LOGIN_WINDOW_MS)) failures.delete(k);
}

export function loginSucceeded(origin: string): void { failures.delete(origin); }
