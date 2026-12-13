// Rotinas de tempo: publicações agendadas e pautas automáticas.
import { officesRepo } from '../db/repos.ts';
import { errText, logError } from '../logs.ts';
import { listAgents } from '../agents/manager.ts';
import { createStory, hasActiveStory, publishDue } from './pipeline.ts';

const lastAuto = new Map<string, number>();

function autoPipeline(): void {
  const now = Date.now();
  for (const office of officesRepo.list()) {
    if (!office.settings.autoPipeline) { lastAuto.delete(office.id); continue; }
    // a contagem começa quando a opção é ligada (ou no boot), não publica nada de surpresa
    if (!lastAuto.has(office.id)) { lastAuto.set(office.id, now); continue; }
    if (now - lastAuto.get(office.id)! < office.settings.pipelineIntervalMin * 60000) continue;
    if (hasActiveStory(office.id)) continue;
    if (!listAgents(office.id).some((a) => a.duties.includes('research') && a.health.ok && a.connection.provider !== 'external')) continue;
    lastAuto.set(office.id, now);
    try { createStory(office.id); } catch (e) { logError(office.id, 'Pauta automática', e); }
  }
}

export function startScheduler(): void {
  setInterval(() => {
    publishDue().catch((e) => console.error('[erro] agendamento:', errText(e)));
    try { autoPipeline(); } catch (e) { console.error('[erro] pauta automática:', errText(e)); }
  }, 30000).unref();
}
