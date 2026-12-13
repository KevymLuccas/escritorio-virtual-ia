// Painel de segurança: estado real de acesso, tokens e tentativas negadas. Somente admin.
import { Router } from 'express';
import type { SecurityReport } from '../../../shared/types.ts';
import { authRequired, requireAdmin, requireSession } from '../auth/auth.ts';
import { audit, recentEvents, STARTED_AT } from '../auth/audit.ts';
import { env } from '../config.ts';
import { errorsRepo, ingestTokensRepo, sessionsRepo } from '../db/repos.ts';
import { mustGetOffice } from '../offices.ts';
import { dropViewers } from '../realtime/hub.ts';

export const securityRouter = Router();

securityRouter.get('/offices/:id/security', requireSession, requireAdmin, (req, res) => {
  const id = String(req.params.id);
  mustGetOffice(id);
  const report: SecurityReport = {
    authRequired: authRequired(),
    secretKeySource: env('SECRET_KEY') ? 'env' : 'file',
    startedAt: STARTED_AT,
    viewerLinks: sessionsRepo.viewers(id),
    adminSessions: sessionsRepo.adminCount(),
    ingestTokenCreatedAt: ingestTokensRepo.createdAt(id),
    events: recentEvents(50),
    errors: errorsRepo.recent(id, 30),
  };
  res.json(report);
});

/** Revoga todos os links de visitante do escritório e derruba quem está assistindo por eles. */
securityRouter.delete('/offices/:id/share', requireSession, requireAdmin, (req, res) => {
  const id = String(req.params.id);
  const office = mustGetOffice(id);
  const revoked = sessionsRepo.removeViewers(id);
  const dropped = dropViewers(id);
  audit('viewers_revoked', `${revoked} link(s) de visitante de "${office.brand.companyName}" revogado(s)`);
  res.json({ revoked, dropped });
});

/** Encerra todas as sessões de administrador (inclusive a atual): todos precisam entrar de novo com a senha. */
securityRouter.delete('/auth/sessions', requireSession, requireAdmin, (_req, res) => {
  const revoked = sessionsRepo.removeAdmins();
  audit('admins_revoked', `${revoked} sessão(ões) de administrador encerrada(s)`);
  res.json({ revoked });
});
