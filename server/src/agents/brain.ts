// Cérebro do escritório: laço que mantém o estado vivo de cada agente
// (ocioso, descansando, humor, energia, produtividade, recuperação de falhas, bate-papo).
import type { Agent, Mood } from '../../../shared/types.ts';
import { officesRepo } from '../db/repos.ts';
import { errText } from '../logs.ts';
import { allAgents, checkHealth, isExternal, isFree, listAgents, rt, setState, touch } from './manager.ts';
import { ingestTimeoutMs } from './adapters/external.ts';
import { closeExternalConversations } from '../ingest/ingest.ts';
import { roomOfType, startSocialChat } from './dialogue.ts';
import { roamTick, socialTick } from './social.ts';

const TICK_MS = 2000;
const REST_MS = 40000;
const REST_BELOW = 25;
const PROBLEM_RETRY_MS = 60000;
const OFFLINE_RETRY_MS = 5 * 60000;
const SOCIAL_GAP_MS = 3 * 60000;

const WORKING = new Set(['working', 'researching', 'writing', 'reviewing', 'publishing', 'meeting']);
const lastSocial = new Map<string, number>();
const checking = new Set<string>();

function moodOf(a: Agent): Mood {
  if (a.status === 'problem') return 'stressed';
  if (a.energy < 30) return 'tired';
  if (WORKING.has(a.status)) return a.energy > 55 ? 'focused' : 'neutral';
  if (a.energy > 75 && (a.status === 'idle' || a.status === 'talking' || a.status === 'resting')) return 'happy';
  return 'neutral';
}

function recheck(a: Agent): void {
  if (checking.has(a.id)) return;
  checking.add(a.id);
  checkHealth(a).catch((e) => console.error('[erro] health:', errText(e))).finally(() => checking.delete(a.id));
}

function tickAgent(a: Agent, now: number): void {
  const r = rt(a.id);

  if (isExternal(a)) {
    // o escritório não comanda agentes externos: só os marca offline quando o sinal some
    if (a.health.ok && now - r.lastSignal > ingestTimeoutMs()) {
      closeExternalConversations(a);
      recheck(a);
    } else if (a.health.ok && a.status === 'idle') {
      // ocioso de verdade (foi o próprio agente que reportou): pode circular pelo escritório
      const office = officesRepo.get(a.officeId);
      if (office) roamTick(office, a, now);
    }
    return;
  }

  if (a.status === 'offline') {
    // tenta reconectar de tempos em tempos (ex.: Ollama foi ligado, variável foi definida)
    if (now - a.health.checkedAt > OFFLINE_RETRY_MS) recheck(a);
    return;
  }
  if (a.status === 'problem') {
    if (!r.busy && now - r.problemAt > PROBLEM_RETRY_MS) { r.problemAt = now; recheck(a); }
    a.mood = 'stressed';
    touch(a);
    return;
  }

  const working = WORKING.has(a.status);
  if (working) a.energy = Math.max(5, a.energy - 0.6);
  else if (a.status === 'resting') a.energy = Math.min(100, a.energy + (75 / (REST_MS / TICK_MS)));
  else if (a.status === 'idle') a.energy = Math.min(100, a.energy + 0.15);

  const target = working ? 100 : a.status === 'talking' ? 60 : a.status === 'resting' ? 45 : 30;
  a.productivity = Math.max(0, Math.min(100, a.productivity * 0.985 + target * 0.015));

  if (!r.busy && r.chatting === 0) {
    if (a.status === 'resting') {
      if (now >= r.restUntil) setState(a, { status: 'idle', taskLabel: '', progress: 0, location: { kind: 'desk' } });
    } else if (a.energy < REST_BELOW) {
      const office = officesRepo.get(a.officeId);
      const roomId = office ? roomOfType(office, Math.random() < 0.5 ? ['cafeteria', 'lounge'] : ['lounge', 'cafeteria']) : null;
      r.restUntil = now + REST_MS;
      setState(a, {
        status: 'resting', taskLabel: 'Recarregando as energias', progress: 0,
        location: roomId ? { kind: 'room', roomId } : { kind: 'desk' },
      });
    } else if (a.status !== 'idle') {
      // nenhuma tarefa o segura: volta a aguardar na mesa
      setState(a, { status: 'idle', taskLabel: '', progress: 0, location: { kind: 'desk' } });
    } else {
      const office = officesRepo.get(a.officeId);
      if (office) roamTick(office, a, now);
    }
  }

  a.mood = moodOf(a);
  touch(a);
}

function maybeSocial(officeId: string, now: number): void {
  const office = officesRepo.get(officeId);
  if (!office?.settings.socialChat) return;
  if (now - (lastSocial.get(officeId) ?? 0) < SOCIAL_GAP_MS) return;
  const free = listAgents(officeId).filter((a) => isFree(a) && a.status === 'idle' && a.permissions.canChatWithAgents && a.energy > REST_BELOW + 10);
  if (free.length < 2) return;
  const [a, b] = free.sort(() => Math.random() - 0.5);
  lastSocial.set(officeId, now);
  startSocialChat(office, a, b);
}

export function startBrain(): void {
  // primeiro health check de todos os agentes no boot
  for (const a of allAgents()) if (!isExternal(a) || a.health.ok) recheck(a);

  setInterval(() => {
    const now = Date.now();
    const offices = new Set<string>();
    for (const a of allAgents()) {
      try { tickAgent(a, now); } catch (e) { console.error('[erro] brain:', errText(e)); }
      offices.add(a.officeId);
    }
    for (const id of offices) {
      try {
        maybeSocial(id, now);
        const office = officesRepo.get(id);
        if (office) socialTick(office, now);
      } catch (e) { console.error('[erro] social:', errText(e)); }
    }
  }, TICK_MS).unref();
}

/** Marca o início da contagem do bate-papo para um escritório recém-carregado. */
export const resetSocialTimer = (officeId: string): void => { lastSocial.set(officeId, Date.now()); };
