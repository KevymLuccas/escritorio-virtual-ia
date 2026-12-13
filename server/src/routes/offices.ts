import { Router } from 'express';
import type { Session } from '../../../shared/types.ts';
import { assertOffice, authRequired, getAuth, HttpError, login, requireAdmin, requireSession } from '../auth/auth.ts';
import { officesRepo, sessionsRepo } from '../db/repos.ts';
import { applyTemplate, createOffice, mustGetOffice, patchOffice, saveLayout } from '../offices.ts';
import { listAgents, removeOfficeAgents, touch } from '../agents/manager.ts';
import { homeRoom } from '../ingest/ingest.ts';
import { isTemplate } from '../../../shared/defaultLayout.ts';
import { audit, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS, loginAllowed, loginFailed, loginSucceeded } from '../auth/audit.ts';

export const officesRouter = Router();

// ---------- Sessão ----------
officesRouter.post('/auth/login', (req, res) => {
  const origin = req.ip || 'origem desconhecida';
  if (!loginAllowed(origin)) {
    audit('login_blocked', `Login bloqueado para ${origin}: ${LOGIN_MAX_FAILURES} senhas erradas em ${LOGIN_WINDOW_MS / 60000} min`);
    throw new HttpError(429, `Muitas tentativas com senha errada. Aguarde ${LOGIN_WINDOW_MS / 60000} minutos e tente de novo.`);
  }
  try {
    const token = login(req.body?.password);
    loginSucceeded(origin);
    audit('login_ok', `Administrador entrou (${origin})`);
    res.json({ token });
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) { loginFailed(origin); audit('login_failed', `Senha de administrador errada (${origin})`); }
    throw e;
  }
});

officesRouter.get('/session', requireSession, (_req, res) => {
  const auth = getAuth(res);
  const session: Session = { role: auth.role, authRequired: authRequired(), officeId: auth.role === 'viewer' ? auth.officeId : null };
  res.json(session);
});

// ---------- Escritórios ----------
officesRouter.get('/offices', requireSession, (_req, res) => {
  const auth = getAuth(res);
  const list = officesRepo.list();
  res.json(auth.role === 'viewer' ? list.filter((o) => o.id === auth.officeId) : list);
});

officesRouter.post('/offices', requireSession, requireAdmin, (req, res) => {
  const name = String(req.body?.companyName ?? '').trim();
  if (!name) throw new HttpError(400, 'Informe o nome da empresa.');
  const template = req.body?.template;
  if (template !== undefined && !isTemplate(template)) throw new HttpError(400, 'Modelo inválido: use "tech" ou "news".');
  res.status(201).json(createOffice(name.slice(0, 60), template));
});

officesRouter.get('/offices/:id', requireSession, (req, res) => {
  assertOffice(res, String(req.params.id));
  res.json(mustGetOffice(String(req.params.id)));
});

officesRouter.patch('/offices/:id', requireSession, requireAdmin, (req, res) => {
  res.json(patchOffice(String(req.params.id), req.body ?? {}));
});

officesRouter.put('/offices/:id/layout', requireSession, requireAdmin, (req, res) => {
  res.json(saveLayout(String(req.params.id), req.body?.layout, req.body?.cost));
});

/** Aplica um modelo pronto e realoca os agentes cujas salas deixaram de existir. */
officesRouter.post('/offices/:id/template', requireSession, requireAdmin, (req, res) => {
  const id = String(req.params.id);
  const template = req.body?.template;
  if (!isTemplate(template)) throw new HttpError(400, 'Modelo inválido: use "tech" ou "news".');
  const office = applyTemplate(id, template);
  const ids = new Set(office.layout.rooms.map((r) => r.id));
  for (const a of listAgents(id)) {
    if (!ids.has(a.department)) a.department = homeRoom(office);
    if (a.location.kind === 'room' && !ids.has(a.location.roomId)) a.location = { kind: 'desk' };
    touch(a, true);
  }
  res.json(office);
});

officesRouter.delete('/offices/:id', requireSession, requireAdmin, (req, res) => {
  mustGetOffice(String(req.params.id));
  removeOfficeAgents(String(req.params.id));
  officesRepo.remove(String(req.params.id));
  res.json({ ok: true });
});

officesRouter.post('/offices/:id/share', requireSession, requireAdmin, (req, res) => {
  mustGetOffice(String(req.params.id));
  res.json({ token: sessionsRepo.create('viewer', String(req.params.id)) });
});
