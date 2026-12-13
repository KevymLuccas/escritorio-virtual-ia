// Redação autônoma: pesquisa → verificação → redação → edição → mídia → preparação → aprovação/publicação.
// Cada etapa é executada por um agente real com a responsabilidade correspondente.
import type { Agent, AgentStatus, Duty, Platform, Story, StoryStage } from '../../../shared/types.ts';
import { DUTY_LABEL, STORY_REWARD, XP_PER_TASK } from '../../../shared/types.ts';
import { storiesRepo, officesRepo } from '../db/repos.ts';
import { uid } from '../db/database.ts';
import { broadcast, notify } from '../realtime/hub.ts';
import { HttpError } from '../auth/auth.ts';
import { logError, errText } from '../logs.ts';
import { addMoney, addXp, mustGetOffice } from '../offices.ts';
import { addMemory, ask, claim, getAgent, isFree, listAgents, release, setState, touch } from '../agents/manager.ts';
import type { ChatHint } from '../agents/adapters/base.ts';
import { fetchFeed, topicFeedUrl } from './feeds.ts';
import type { FeedItem } from './feeds.ts';
import { PLATFORMS, publishers } from './publishers/index.ts';

interface StageDef { duty: Duty; status: AgentStatus; label: string; next: StoryStage }
const STAGES: Partial<Record<StoryStage, StageDef>> = {
  research: { duty: 'research', status: 'researching', label: 'Pesquisando pauta', next: 'verify' },
  verify: { duty: 'verify', status: 'reviewing', label: 'Verificando informações', next: 'write' },
  write: { duty: 'write', status: 'writing', label: 'Escrevendo a matéria', next: 'edit' },
  edit: { duty: 'edit', status: 'reviewing', label: 'Revisando o texto', next: 'media' },
  media: { duty: 'media', status: 'working', label: 'Preparando a mídia', next: 'prepare' },
  prepare: { duty: 'publish', status: 'publishing', label: 'Preparando a publicação', next: 'approval' },
};
export const isActiveStage = (s: StoryStage): boolean => s in STAGES;

const inFlight = new Set<string>();
const failures = new Map<string, number>();
const MAX_FAILURES = 3;

function save(story: Story): void {
  story.updatedAt = Date.now();
  storiesRepo.save(story);
  broadcast(story.officeId, { type: 'story.update', story });
}

export function mustGetStory(id: string): Story {
  const s = storiesRepo.get(id);
  if (!s) throw new HttpError(404, 'Matéria não encontrada.');
  return s;
}

export function createStory(officeId: string, topicRaw?: unknown): Story {
  mustGetOffice(officeId);
  const topic = String(topicRaw ?? '').trim().slice(0, 120);
  const now = Date.now();
  const story: Story = {
    id: uid(), officeId, title: topic ? `Pauta: ${topic}` : 'Nova pauta', topic, sourceUrl: '', sourceName: '', imageUrl: '',
    stage: 'research', waitingFor: '', body: '', caption: '', steps: [], platforms: [], results: [],
    scheduledAt: null, simulated: false, createdAt: now, updatedAt: now,
  };
  save(story);
  setImmediate(pump);
  return story;
}

export const hasActiveStory = (officeId: string): boolean =>
  storiesRepo.listByOffice(officeId).some((s) => isActiveStage(s.stage));

// ---------- Etapas ----------
/** "Título\n\ncorpo" → partes. Tolera markdown e prefixos como "Título:". */
export function splitTitleBody(text: string, fallbackTitle: string): { title: string; body: string } {
  const lines = text.trim().split(/\r?\n/);
  const first = (lines.shift() || '').replace(/^#+\s*/, '').replace(/^\*\*(.*)\*\*$/, '$1').replace(/^t[ií]tulo\s*:\s*/i, '').trim();
  const body = lines.join('\n').trim();
  if (!body) return { title: fallbackTitle, body: text.trim() };
  return { title: (first || fallbackTitle).slice(0, 200), body };
}

interface StepOutcome { output: string; simulated: boolean }

async function doResearch(story: Story, agent: Agent): Promise<StepOutcome> {
  const office = mustGetOffice(story.officeId);
  const urls = story.topic ? [topicFeedUrl(story.topic)] : office.settings.feeds;
  if (!urls.length) throw new Error('Nenhum feed RSS configurado nas configurações do escritório.');

  const items: FeedItem[] = [];
  const feedErrors: string[] = [];
  for (const url of urls) {
    try { items.push(...await fetchFeed(url)); } catch (e) { feedErrors.push(errText(e)); }
  }
  const covered = new Set(storiesRepo.listByOffice(story.officeId).filter((s) => s.id !== story.id).map((s) => s.sourceUrl).filter(Boolean));
  const seen = new Set<string>();
  const fresh = items.filter((i) => !covered.has(i.link) && !seen.has(i.link) && seen.add(i.link)).slice(0, 15);
  if (!fresh.length) {
    throw new Error(feedErrors.length ? feedErrors.join(' ') : 'Os feeds não trouxeram nenhuma pauta nova (todas já foram cobertas).');
  }

  const list = fresh.map((i, n) => `${n + 1}. ${i.title}${i.source ? ` — ${i.source}` : ''}${i.description ? `\n   ${i.description.slice(0, 240)}` : ''}`).join('\n');
  const res = await ask(agent, [{
    role: 'user',
    content: `Estas são as notícias disponíveis agora nos feeds${story.topic ? ` sobre "${story.topic}"` : ''}:\n\n${list}\n\n`
      + 'Escolha a pauta mais relevante para o nosso público. Responda com o NÚMERO da pauta sozinho na primeira linha e, em seguida, um resumo de 3 a 5 frases explicando o fato e por que ele importa. Use apenas as informações acima.',
  }], { kind: 'research' });

  const n = parseInt(res.text.match(/\d+/)?.[0] ?? '1', 10);
  const item = fresh[n >= 1 && n <= fresh.length ? n - 1 : 0];
  story.title = item.title;
  story.sourceUrl = item.link;
  story.sourceName = item.source;
  story.imageUrl = item.imageUrl;
  if (!story.topic) story.topic = item.source || 'Geral';
  storiesRepo.setMaterial(story.id, `Título original: ${item.title}\nFonte: ${item.source}\nLink: ${item.link}\nTrecho da fonte: ${item.description || '(a fonte não forneceu trecho)'}`);
  return { output: res.text.replace(/^\s*\d+[.)\s]*\n?/, '').trim() || res.text, simulated: res.simulated };
}

async function runStage(story: Story, agent: Agent): Promise<StepOutcome> {
  const material = storiesRepo.getMaterial(story.id);
  const lastOf = (stage: StoryStage) => [...story.steps].reverse().find((s) => s.stage === stage)?.output ?? '';
  const hint = (kind: string): ChatHint => ({ kind, title: story.title });
  const say = async (kind: string, content: string): Promise<StepOutcome> => {
    const res = await ask(agent, [{ role: 'user', content }], hint(kind));
    return { output: res.text, simulated: res.simulated };
  };

  switch (story.stage) {
    case 'research':
      return doResearch(story, agent);
    case 'verify':
      return say('verify',
        `Verifique a pauta abaixo antes de ela ir para a redação.\n\nMATERIAL DA FONTE:\n${material}\n\nRESUMO DO PESQUISADOR:\n${lastOf('research')}\n\n`
        + 'Aponte se o resumo é consistente com o material da fonte, o que não pode ser afirmado com o que temos e liste os pontos de atenção para o redator. Seja objetivo (até 8 linhas). Não invente fatos.');
    case 'write': {
      const out = await say('write',
        `Escreva a matéria sobre a pauta abaixo.\n\nMATERIAL DA FONTE:\n${material}\n\nRESUMO DA PESQUISA:\n${lastOf('research')}\n\nPONTOS DE ATENÇÃO DA VERIFICAÇÃO:\n${lastOf('verify')}\n\n`
        + 'Formato: primeira linha com o título (sem aspas nem markdown), linha em branco e depois de 3 a 5 parágrafos. Use somente fatos presentes no material; cite a fonte no texto.');
      const { title, body } = splitTitleBody(out.output, story.title);
      story.title = title;
      story.body = body;
      return out;
    }
    case 'edit': {
      const out = await say('edit',
        `Revise a matéria abaixo: clareza, gramática, tom jornalístico e fidelidade à fonte.\n\nPONTOS DE ATENÇÃO DA VERIFICAÇÃO:\n${lastOf('verify')}\n\nTÍTULO: ${story.title}\n\nTEXTO:\n${story.body}\n\n`
        + 'Devolva apenas a versão final, no formato: primeira linha com o título, linha em branco e o texto revisado.');
      const { title, body } = splitTitleBody(out.output, story.title);
      story.title = title;
      story.body = body;
      return out;
    }
    case 'media':
      return say('media',
        `Cuide da mídia da matéria "${story.title}".\n${story.imageUrl ? `A fonte forneceu esta imagem: ${story.imageUrl}` : 'A fonte não forneceu imagem.'}\n\nTEXTO:\n${story.body.slice(0, 1500)}\n\n`
        + 'Escreva: (1) um briefing curto da imagem ideal para ilustrar a matéria e (2) o texto alternativo (alt) da imagem.');
    case 'prepare': {
      const out = await say('prepare',
        `Prepare a publicação da matéria "${story.title}" nas redes sociais.\n\nTEXTO:\n${story.body.slice(0, 1800)}\n\n`
        + 'Escreva apenas a legenda, com até 500 caracteres, chamando para a leitura e terminando com 3 a 5 hashtags.');
      story.caption = out.output.trim().slice(0, 2000);
      return out;
    }
    default:
      throw new Error(`Etapa inesperada: ${story.stage}`);
  }
}

async function runStep(storyId: string, agent: Agent): Promise<void> {
  let story = mustGetStory(storyId);
  const def = STAGES[story.stage]!;
  const stage = story.stage;
  const started = Date.now();
  setState(agent, { status: def.status, taskLabel: `${def.label}: ${story.title}`.slice(0, 140), progress: 0.02, location: { kind: 'desk' } });
  if (story.waitingFor) { story.waitingFor = ''; save(story); }

  // a duração de uma chamada de IA é desconhecida: o progresso se aproxima de 95% e fecha ao terminar
  const timer = setInterval(() => {
    if (agent.status !== def.status) return;
    agent.progress = Math.min(0.95, 1 - Math.exp(-(Date.now() - started) / 12000));
    touch(agent);
  }, 1000);

  try {
    const outcome = await runStage(story, agent);
    // o usuário pode ter rejeitado a pauta enquanto o agente trabalhava
    const current = storiesRepo.get(storyId);
    if (!current || current.stage !== stage) return;
    story = { ...story, stage: current.stage };

    story.steps.push({ stage, agentId: agent.id, agentName: agent.name, output: outcome.output, ts: Date.now(), simulated: outcome.simulated });
    if (outcome.simulated) story.simulated = true;
    failures.delete(story.id);
    agent.tasksDone++;
    addMemory(agent, 'task', `${def.label} — "${story.title}". Resultado: ${outcome.output.slice(0, 300)}`);
    addXp(story.officeId, XP_PER_TASK);

    if (stage === 'prepare') {
      const office = mustGetOffice(story.officeId);
      if (office.settings.requireApproval || !agent.permissions.canPublish) {
        story.stage = 'approval';
        save(story);
        notify(story.officeId, 'info', `"${story.title}" está aguardando sua aprovação.`);
      } else {
        save(story);
        await publishStory(story, ['internal']);
      }
    } else {
      story.stage = def.next;
      save(story);
    }
  } catch (e) {
    const n = (failures.get(storyId) ?? 0) + 1;
    failures.set(storyId, n);
    const current = storiesRepo.get(storyId);
    if (current && current.stage === stage) {
      if (n >= MAX_FAILURES) {
        current.stage = 'error';
        current.waitingFor = `Falhou ${n} vezes na etapa ${DUTY_LABEL[def.duty]}: ${errText(e)}`;
        failures.delete(storyId);
      } else {
        current.waitingFor = `Tentativa ${n} de ${MAX_FAILURES} falhou (${errText(e)}). Tentando de novo.`;
      }
      save(current);
    }
    // falhas de IA já foram registradas por ask(); as demais (feeds etc.) registramos aqui
    if (agent.status !== 'problem') logError(story.officeId, `Redação (${DUTY_LABEL[def.duty]})`, e);
  } finally {
    clearInterval(timer);
    release(agent);
    if (getAgent(agent.id) && agent.status === def.status) setState(agent, { status: 'idle', taskLabel: '', progress: 0 });
    touch(agent, true);
  }
}

function pickAgent(officeId: string, def: StageDef): { agent: Agent | null; reason: string } {
  const withDuty = listAgents(officeId).filter((a) => a.duties.includes(def.duty) && a.connection.provider !== 'external');
  const label = DUTY_LABEL[def.duty];
  if (!withDuty.length) return { agent: null, reason: `Nenhum agente tem a função ${label}. Contrate ou edite um agente com essa responsabilidade.` };
  let pool = withDuty.filter((a) => a.health.ok && a.status !== 'offline' && a.status !== 'problem');
  if (!pool.length) return { agent: null, reason: `Os agentes com a função ${label} estão offline ou com problema.` };
  if (def.duty === 'research') {
    pool = pool.filter((a) => a.permissions.canUseWeb);
    if (!pool.length) return { agent: null, reason: `Nenhum agente de ${label} tem permissão para acessar a web (feeds).` };
  }
  const free = pool.filter(isFree).sort((a, b) => a.tasksDone - b.tasksDone);
  if (!free.length) return { agent: null, reason: `Aguardando um agente de ${label} ficar livre.` };
  return { agent: free[0], reason: '' };
}

/** Distribui as matérias em andamento entre os agentes livres. */
export function pump(): void {
  let stories: Story[];
  try { stories = storiesRepo.all().filter((s) => isActiveStage(s.stage) && !inFlight.has(s.id)); } catch (e) { console.error('[erro] pump:', errText(e)); return; }
  for (const story of stories) {
    if (!officesRepo.get(story.officeId)) continue;
    const def = STAGES[story.stage]!;
    const { agent, reason } = pickAgent(story.officeId, def);
    if (!agent || !claim(agent)) {
      const msg = reason || 'Aguardando agente livre.';
      const retrying = story.waitingFor.startsWith('Tentativa');
      if (story.waitingFor !== msg && !(retrying && msg.startsWith('Aguardando'))) { story.waitingFor = msg; save(story); }
      continue;
    }
    inFlight.add(story.id);
    runStep(story.id, agent)
      .catch((e) => console.error('[erro] etapa:', errText(e)))
      .finally(() => { inFlight.delete(story.id); setImmediate(pump); });
  }
}

export function startPipeline(): void {
  setInterval(pump, 3000).unref();
  setImmediate(pump); // retoma matérias inacabadas após reinício
}

// ---------- Aprovação e publicação ----------
export async function publishStory(story: Story, platforms: Platform[]): Promise<Story> {
  const targets = platforms.length ? platforms : (['internal'] as Platform[]);
  story.platforms = targets;
  const publisherAgent = listAgents(story.officeId).find((a) => a.duties.includes('publish') && isFree(a) && claim(a)) ?? null;
  if (publisherAgent) setState(publisherAgent, { status: 'publishing', taskLabel: `Publicando: ${story.title}`.slice(0, 140), progress: 0.1, location: { kind: 'desk' } });
  try {
    let done = 0;
    for (const p of targets) {
      let result: { ok: boolean; detail: string };
      try { result = await publishers[p].publish(story); } catch (e) { result = { ok: false, detail: errText(e) }; }
      story.results.push({ platform: p, ok: result.ok, detail: result.detail, ts: Date.now() });
      if (!result.ok) logError(story.officeId, `Publicação (${p})`, result.detail);
      done++;
      if (publisherAgent) { publisherAgent.progress = done / targets.length; touch(publisherAgent); }
    }
    const okCount = story.results.slice(-targets.length).filter((r) => r.ok).length;
    story.scheduledAt = null;
    if (okCount > 0) {
      story.stage = 'published';
      story.waitingFor = '';
      save(story);
      addMoney(story.officeId, STORY_REWARD);
      addXp(story.officeId, XP_PER_TASK);
      if (publisherAgent) { publisherAgent.tasksDone++; addMemory(publisherAgent, 'task', `Publiquei "${story.title}" em: ${targets.join(', ')}.`); }
      notify(story.officeId, 'success', `"${story.title}" foi publicada (${okCount}/${targets.length} plataformas).`);
    } else {
      story.stage = 'approval';
      story.waitingFor = `Falha ao publicar: ${story.results[story.results.length - 1]?.detail ?? 'erro desconhecido'}`;
      save(story);
    }
    return story;
  } finally {
    if (publisherAgent) {
      release(publisherAgent);
      if (getAgent(publisherAgent.id) && publisherAgent.status === 'publishing') setState(publisherAgent, { status: 'idle', taskLabel: '', progress: 0 });
      touch(publisherAgent, true);
    }
  }
}

export async function approveStory(id: string, platformsRaw: unknown, scheduledAtRaw: unknown): Promise<Story> {
  const story = mustGetStory(id);
  if (!['approval', 'scheduled', 'error'].includes(story.stage)) throw new HttpError(409, 'Esta matéria não está aguardando aprovação.');
  if (!story.body.trim()) throw new HttpError(409, 'A matéria ainda não tem texto para publicar.');
  const platforms = (Array.isArray(platformsRaw) ? platformsRaw : []).filter((p): p is Platform => PLATFORMS.includes(p));
  if (!platforms.length) throw new HttpError(400, `Escolha ao menos uma plataforma: ${PLATFORMS.join(', ')}.`);
  if (inFlight.has(id)) throw new HttpError(409, 'Esta matéria já está sendo publicada.');

  const when = scheduledAtRaw == null ? 0 : Number(scheduledAtRaw);
  if (scheduledAtRaw != null && !Number.isFinite(when)) throw new HttpError(400, 'Data de agendamento inválida.');
  if (when > Date.now()) {
    story.stage = 'scheduled';
    story.platforms = platforms;
    story.scheduledAt = when;
    story.waitingFor = '';
    save(story);
    return story;
  }
  inFlight.add(id);
  try { return await publishStory(story, platforms); } finally { inFlight.delete(id); }
}

export function rejectStory(id: string): Story {
  const story = mustGetStory(id);
  if (story.stage === 'published') throw new HttpError(409, 'Esta matéria já foi publicada.');
  story.stage = 'rejected';
  story.waitingFor = '';
  story.scheduledAt = null;
  failures.delete(id);
  save(story);
  return story;
}

export function editStory(id: string, patch: { title?: unknown; body?: unknown; caption?: unknown }): Story {
  const story = mustGetStory(id);
  if (story.stage === 'published') throw new HttpError(409, 'Matéria já publicada não pode ser editada.');
  if (patch.title !== undefined) {
    const t = String(patch.title).trim();
    if (!t) throw new HttpError(400, 'O título não pode ficar vazio.');
    story.title = t.slice(0, 200);
  }
  if (patch.body !== undefined) story.body = String(patch.body);
  if (patch.caption !== undefined) story.caption = String(patch.caption).slice(0, 2200);
  save(story);
  return story;
}

/** Publica as matérias agendadas cujo horário chegou. */
export async function publishDue(): Promise<void> {
  const now = Date.now();
  for (const story of storiesRepo.all()) {
    if (story.stage !== 'scheduled' || !story.scheduledAt || story.scheduledAt > now || inFlight.has(story.id)) continue;
    inFlight.add(story.id);
    try { await publishStory(story, story.platforms); }
    catch (e) { logError(story.officeId, 'Agendamento', e); }
    finally { inFlight.delete(story.id); }
  }
}
