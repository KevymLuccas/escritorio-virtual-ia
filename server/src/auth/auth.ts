// Autenticação por token. Sem ADMIN_PASSWORD o servidor roda em modo local (todos admin).
import { timingSafeEqual, createHash } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { Role } from '../../../shared/types.ts';
import { config } from '../config.ts';
import { sessionsRepo } from '../db/repos.ts';

export interface Auth { role: Role; officeId: string | null }

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export const authRequired = (): boolean => config.adminPassword.length > 0;

/** Resolve um token em papel. Token de viewer vale mesmo em modo local (link do cliente é sempre somente-leitura). */
export function resolveToken(token: string): Auth | null {
  if (token) {
    const s = sessionsRepo.get(token);
    if (s) return s;
  }
  return authRequired() ? null : { role: 'admin', officeId: null };
}

export function tokenFrom(req: Request): string {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

export function login(password: string): string {
  if (!authRequired()) throw new HttpError(400, 'O servidor está em modo local: não há senha configurada (ADMIN_PASSWORD).');
  const a = createHash('sha256').update(String(password ?? '')).digest();
  const b = createHash('sha256').update(config.adminPassword).digest();
  if (!timingSafeEqual(a, b)) throw new HttpError(401, 'Senha incorreta.');
  return sessionsRepo.create('admin', null);
}

export const getAuth = (res: Response): Auth => res.locals.auth as Auth;

/** Exige sessão válida (admin ou viewer). */
export function requireSession(req: Request, res: Response, next: NextFunction): void {
  const auth = resolveToken(tokenFrom(req));
  if (!auth) { res.status(401).json({ error: 'Login necessário.', authRequired: true }); return; }
  res.locals.auth = auth;
  next();
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction): void {
  if (getAuth(res).role !== 'admin') { res.status(403).json({ error: 'Acesso somente leitura: esta ação exige administrador.' }); return; }
  next();
}

/** Viewer só enxerga o escritório ao qual o link pertence. */
export function assertOffice(res: Response, officeId: string): void {
  const auth = getAuth(res);
  if (auth.role === 'viewer' && auth.officeId !== officeId) throw new HttpError(403, 'Este link não dá acesso a esse escritório.');
}
