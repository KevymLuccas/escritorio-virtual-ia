import { Router } from 'express';
import { HttpError, requireAdmin, requireSession, tokenFrom } from '../auth/auth.ts';
import { errText } from '../logs.ts';
import { audit } from '../auth/audit.ts';
import {
  applyEvent, cleanEvent, consumeRate, getIngestToken, MAX_EVENTS_PER_CALL, officeForIngestToken,
  RATE_LIMIT_PER_MIN, rotateIngestToken,
} from '../ingest/ingest.ts';

export const ingestRouter = Router();

// Token de ingestão: só o admin vê ou rotaciona.
ingestRouter.get('/offices/:id/ingest-token', requireSession, requireAdmin, (req, res) => {
  res.json({ token: getIngestToken(String(req.params.id)) });
});
ingestRouter.post('/offices/:id/ingest-token', requireSession, requireAdmin, (req, res) => {
  const token = rotateIngestToken(String(req.params.id));
  audit('ingest_rotated', 'Token de integração trocado; o anterior deixou de valer');
  res.json({ token });
});

// Recebe eventos dos agentes externos. Autenticado SOMENTE pelo token de ingestão do escritório.
ingestRouter.post('/ingest', (req, res) => {
  const token = tokenFrom(req);
  const officeId = officeForIngestToken(token);
  if (!officeId) audit('ingest_denied', `Evento de agente recusado: token de integração ${token ? 'inválido' : 'ausente'} (${req.ip || 'origem desconhecida'})`);
  if (!officeId) { res.status(401).json({ error: 'Token de ingestão ausente ou inválido. Envie "Authorization: Bearer <token de ingestão>".' }); return; }

  const body = req.body;
  const list: unknown[] = body && Array.isArray(body.events) ? body.events : [body];
  if (!list.length) throw new HttpError(400, 'Nenhum evento enviado.');
  if (list.length > MAX_EVENTS_PER_CALL) throw new HttpError(400, `Máximo de ${MAX_EVENTS_PER_CALL} eventos por chamada (recebidos ${list.length}).`);
  if (!consumeRate(token, list.length)) {
    audit('ingest_rate_limited', `Limite de ${RATE_LIMIT_PER_MIN} eventos por minuto excedido por um sistema de agentes (${req.ip || 'origem desconhecida'})`);
    res.status(429).json({ error: `Limite de ${RATE_LIMIT_PER_MIN} eventos por minuto excedido para este token. Aguarde e tente de novo.` });
    return;
  }

  const agents: { name: string; id: string }[] = [];
  const errors: { index: number; agent: string; status: number; error: string }[] = [];
  list.forEach((raw, index) => {
    try {
      const done = applyEvent(officeId, cleanEvent(raw));
      if (!agents.some((a) => a.id === done.id)) agents.push(done);
    } catch (e) {
      const status = e instanceof HttpError ? e.status : 500;
      if (status === 500) console.error('[erro] ingestão:', e);
      errors.push({ index, agent: String((raw as any)?.agent ?? '').slice(0, 60), status, error: e instanceof HttpError ? e.message : `Erro interno: ${errText(e)}` });
    }
  });

  if (!errors.length) { res.json({ ok: true, agents }); return; }
  // eventos válidos do lote já foram aplicados; o status HTTP é o do primeiro erro
  res.status(errors[0].status).json({ ok: false, error: errors[0].error, agents, errors });
});
