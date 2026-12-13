import { Router } from 'express';
import type { Report } from '../../../shared/types.ts';
import { assertOffice, requireAdmin, requireSession } from '../auth/auth.ts';
import { errorsRepo, storiesRepo } from '../db/repos.ts';
import { mustGetOffice } from '../offices.ts';
import { listAgents } from '../agents/manager.ts';
import { approveStory, createStory, editStory, rejectStory } from '../newsroom/pipeline.ts';
import { platformStatuses } from '../newsroom/publishers/index.ts';

export const newsroomRouter = Router();
newsroomRouter.use(requireSession);

newsroomRouter.get('/offices/:id/stories', (req, res) => {
  assertOffice(res, String(req.params.id));
  mustGetOffice(String(req.params.id));
  res.json(storiesRepo.listByOffice(String(req.params.id)));
});

newsroomRouter.post('/offices/:id/stories', requireAdmin, (req, res) => {
  res.status(201).json(createStory(String(req.params.id), req.body?.topic));
});

newsroomRouter.post('/stories/:id/approve', requireAdmin, async (req, res) => {
  res.json(await approveStory(String(req.params.id), req.body?.platforms, req.body?.scheduledAt));
});

newsroomRouter.post('/stories/:id/reject', requireAdmin, (req, res) => {
  res.json(rejectStory(String(req.params.id)));
});

newsroomRouter.patch('/stories/:id', requireAdmin, (req, res) => {
  res.json(editStory(String(req.params.id), req.body ?? {}));
});

newsroomRouter.get('/offices/:id/platforms', (req, res) => {
  assertOffice(res, String(req.params.id));
  mustGetOffice(String(req.params.id));
  res.json(platformStatuses());
});

newsroomRouter.get('/offices/:id/report', (req, res) => {
  assertOffice(res, String(req.params.id));
  mustGetOffice(String(req.params.id));
  const stories = storiesRepo.listByOffice(String(req.params.id), 5000);
  const storiesByStage: Record<string, number> = {};
  for (const s of stories) storiesByStage[s.stage] = (storiesByStage[s.stage] ?? 0) + 1;
  const report: Report = {
    storiesByStage,
    publishedTotal: storiesByStage.published ?? 0,
    agents: listAgents(String(req.params.id)).map((a) => ({
      id: a.id, name: a.name, tasksDone: a.tasksDone, productivity: Math.round(a.productivity), status: a.status,
    })),
    errors: errorsRepo.recent(String(req.params.id), 50),
  };
  res.json(report);
});
