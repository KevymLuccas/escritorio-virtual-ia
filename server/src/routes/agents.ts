import { Router } from 'express';
import { assertOffice, HttpError, requireAdmin, requireSession } from '../auth/auth.ts';
import { activitiesRepo, conversationsRepo, memoriesRepo } from '../db/repos.ts';
import { mustGetOffice } from '../offices.ts';
import {
  chatWithUser, checkHealth, createAgent, listAgents, mustGetAgent, removeAgent, rt, updateAgent,
} from '../agents/manager.ts';
import { startMeeting } from '../agents/dialogue.ts';

export const agentsRouter = Router();
agentsRouter.use(requireSession);

agentsRouter.get('/offices/:id/agents', (req, res) => {
  assertOffice(res, String(req.params.id));
  mustGetOffice(String(req.params.id));
  res.json(listAgents(String(req.params.id)));
});

agentsRouter.post('/offices/:id/agents', requireAdmin, async (req, res) => {
  res.status(201).json(await createAgent(String(req.params.id), req.body));
});

agentsRouter.patch('/agents/:id', requireAdmin, async (req, res) => {
  res.json(await updateAgent(String(req.params.id), req.body));
});

agentsRouter.delete('/agents/:id', requireAdmin, (req, res) => {
  if (rt(String(req.params.id)).busy) throw new HttpError(409, 'O agente está no meio de uma tarefa. Aguarde terminar para removê-lo.');
  removeAgent(String(req.params.id));
  res.json({ ok: true });
});

agentsRouter.post('/agents/:id/test', requireAdmin, async (req, res) => {
  res.json(await checkHealth(mustGetAgent(String(req.params.id))));
});

agentsRouter.get('/agents/:id/detail', (req, res) => {
  const a = mustGetAgent(String(req.params.id));
  assertOffice(res, a.officeId);
  res.json({
    memories: memoriesRepo.recent(a.id, 50),
    activities: activitiesRepo.recent(a.id, 50),
    conversations: conversationsRepo.listByAgent(a.officeId, a.id),
  });
});

agentsRouter.post('/agents/:id/chat', requireAdmin, async (req, res) => {
  res.json(await chatWithUser(mustGetAgent(String(req.params.id)), req.body?.text));
});

agentsRouter.delete('/agents/:id/memories', requireAdmin, (req, res) => {
  memoriesRepo.clear(mustGetAgent(String(req.params.id)).id);
  res.json({ ok: true });
});

// ---------- Conversas ----------
agentsRouter.get('/offices/:id/conversations', (req, res) => {
  assertOffice(res, String(req.params.id));
  res.json(conversationsRepo.listByOffice(String(req.params.id)));
});

agentsRouter.get('/conversations/:id', (req, res) => {
  const c = conversationsRepo.get(String(req.params.id));
  if (!c) throw new HttpError(404, 'Conversa não encontrada.');
  assertOffice(res, c.officeId);
  res.json({ ...c, messages: conversationsRepo.messages(c.id) });
});

agentsRouter.post('/offices/:id/meetings', requireAdmin, (req, res) => {
  res.status(201).json(startMeeting(String(req.params.id), req.body?.topic, req.body?.agentIds));
});
