// Gerenciador de agentes: cadastro, conexão, persona, memória e estado vivo.
// O estado em memória é a fonte da verdade; cada mudança é persistida e transmitida.
import type {
  Agent, AgentInput, AgentStatus, Appearance, ConnectionHealth, Duty, Memory, ProviderKind, ChatMessage,
} from '../../../shared/types.ts';
import { HIRE_COST, maxAgentsForLevel } from '../../../shared/types.ts';
import { agentsRepo, memoriesRepo, activitiesRepo, conversationsRepo, officesRepo } from '../db/repos.ts';
import { uid } from '../db/database.ts';
import { broadcast } from '../realtime/hub.ts';
import { HttpError } from '../auth/auth.ts';
import { env } from '../config.ts';
import { logError, errText } from '../logs.ts';
import { mustGetOffice, updateOffice } from '../offices.ts';
import { encryptSecret, decryptSecret } from './secrets.ts';
import { createAdapter, PROVIDERS } from './registry.ts';
import type { Adapter, ChatMsg, ChatHint, ChatResult } from './adapters/base.ts';
import { healthFail } from './adapters/base.ts';
import { EXTERNAL_CHAT_ERROR } from './adapters/external.ts';

/** Estado de execução que não vai para o banco nem para o cliente. */
export interface Runtime {
  busy: boolean; // reservado por uma tarefa (pipeline, reunião, conversa entre agentes)
  chatting: number; // conversas com o usuário em andamento
  restUntil: number;
  problemAt: number;
  lastKey: string;
  lastSignal: number; // só 'external': horário do último evento de ingestão
}

const agents = new Map<string, Agent>();
const runtimes = new Map<string, Runtime>();
const DUTIES: Duty[] = ['research', 'verify', 'write', 'edit', 'media', 'publish'];

export const rt = (id: string): Runtime => {
  let r = runtimes.get(id);
  if (!r) { r = { busy: false, chatting: 0, restUntil: 0, problemAt: 0, lastKey: '', lastSignal: 0 }; runtimes.set(id, r); }
  return r;
};

export function loadAgents(): void {
  for (const { agent } of agentsRepo.all()) {
    if (agent.connection.provider === 'external') {
      // agentes externos mantêm o último estado reportado; o timeout de sinal decide se ficam offline
      rt(agent.id).lastSignal = agent.health?.ok ? agent.health.checkedAt : 0;
      agents.set(agent.id, agent);
      continue;
    }
    // nenhum trabalho sobrevive a um reinício: volta ao estado neutro até o primeiro health check
    agent.status = agent.health?.ok ? 'idle' : 'offline';
    agent.taskLabel = '';
    agent.progress = 0;
    agent.location = { kind: 'desk' };
    agents.set(agent.id, agent);
  }
}

export const listAgents = (officeId: string): Agent[] => [...agents.values()].filter((a) => a.officeId === officeId);
export const allAgents = (): Agent[] => [...agents.values()];
export const getAgent = (id: string): Agent | null => agents.get(id) ?? null;
export function mustGetAgent(id: string): Agent {
  const a = agents.get(id);
  if (!a) throw new HttpError(404, 'Agente não encontrado.');
  return a;
}
export const isOnline = (a: Agent): boolean => a.health.ok && a.status !== 'offline' && a.status !== 'problem';

// ---------- Estado vivo ----------
const stateKey = (a: Agent): string => [
  a.status, a.taskLabel, Math.round(a.progress * 20), JSON.stringify(a.location), a.mood,
  Math.round(a.energy / 5), Math.round(a.productivity / 5), a.tasksDone, a.health.ok, a.health.checkedAt,
].join('|');

/** Persiste e transmite o agente se algo relevante mudou (ou sempre, com force). */
export function touch(a: Agent, force = false): void {
  if (!agents.has(a.id)) return; // removido durante uma tarefa
  const key = stateKey(a);
  const r = rt(a.id);
  if (!force && key === r.lastKey) return;
  r.lastKey = key;
  agentsRepo.save(a);
  broadcast(a.officeId, { type: 'agent.update', agent: a });
}

export function setState(
  a: Agent,
  patch: { status?: AgentStatus; taskLabel?: string; progress?: number; location?: Agent['location'] },
): void {
  const changed = (patch.status !== undefined && patch.status !== a.status)
    || (patch.taskLabel !== undefined && patch.taskLabel !== a.taskLabel);
  Object.assign(a, patch);
  if (changed && agents.has(a.id)) activitiesRepo.add(a.id, a.status, a.taskLabel);
  touch(a);
}

/** Reserva o agente para uma tarefa. Retorna false se já estiver ocupado. */
export function claim(a: Agent): boolean {
  const r = rt(a.id);
  if (r.busy) return false;
  r.busy = true;
  return true;
}
export function release(a: Agent): void { rt(a.id).busy = false; }
export const isExternal = (a: Agent): boolean => a.connection.provider === 'external';
/** Livre para receber tarefa do escritório. Agentes external nunca são comandados daqui. */
export const isFree = (a: Agent): boolean => !isExternal(a) && isOnline(a) && !rt(a.id).busy && a.status !== 'resting' && rt(a.id).chatting === 0;

// ---------- Conexão ----------
function resolveSecret(a: Agent): string | null {
  const envName = a.connection.secretEnv.trim();
  if (envName) {
    const v = env(envName);
    if (v) return v;
  }
  const enc = agentsRepo.getSecret(a.id);
  if (enc) return decryptSecret(enc);
  return null;
}

function adapterFor(a: Agent): Adapter {
  return createAdapter(a.connection.provider, {
    agentName: a.name, agentRole: a.role, model: a.connection.model.trim(),
    baseUrl: a.connection.baseUrl.trim(), secret: isExternal(a) ? null : resolveSecret(a),
    lastSignalAt: rt(a.id).lastSignal,
  });
}

/** Teste real de conexão; atualiza health e status. */
export async function checkHealth(a: Agent): Promise<ConnectionHealth> {
  let health: ConnectionHealth;
  try {
    health = await adapterFor(a).health();
    const envName = a.connection.secretEnv.trim();
    if (!health.ok && !isExternal(a) && envName && !env(envName) && !a.connection.hasSecret) {
      health = healthFail(`A variável de ambiente ${envName} não está definida no .env do servidor. ${health.detail}`);
    }
  } catch (e) { health = healthFail(errText(e)); }
  if (!agents.has(a.id)) return health;
  a.health = health;
  const r = rt(a.id);
  if (!health.ok) {
    r.problemAt = 0;
    if (!r.busy) setState(a, { status: 'offline', taskLabel: '', progress: 0, location: { kind: 'desk' } });
  } else if (!isExternal(a) && (a.status === 'offline' || a.status === 'problem')) {
    r.problemAt = 0;
    if (!r.busy) setState(a, { status: 'idle', taskLabel: '', progress: 0, location: { kind: 'desk' } });
  }
  touch(a, true);
  return health;
}

// ---------- Persona e memória ----------
export function addMemory(a: Agent, kind: Memory['kind'], content: string): void {
  if (agents.has(a.id)) memoriesRepo.add(a.id, kind, content.slice(0, 1200));
}

export function persona(a: Agent): string {
  const office = officesRepo.get(a.officeId);
  const company = office?.brand.companyName || 'a empresa';
  const mem = memoriesRepo.recent(a.id, 12).reverse();
  const lines = [
    `Você é ${a.name}, ${a.role || 'integrante da equipe'} na empresa ${company}.`,
    a.specialty && `Especialidade: ${a.specialty}.`,
    a.personality && `Personalidade: ${a.personality}.`,
    a.backstory && `História: ${a.backstory}.`,
    a.goals && `Objetivos: ${a.goals}.`,
    mem.length ? `Suas memórias recentes (da mais antiga para a mais nova):\n${mem.map((m) => `- ${m.content}`).join('\n')}` : '',
    'Responda sempre em português do Brasil, mantendo sua personalidade. Seja direto e não invente fatos.',
  ];
  return lines.filter(Boolean).join('\n');
}

/**
 * Chamada real à IA do agente. Em caso de falha, marca o agente como "com problema",
 * registra o erro e relança.
 */
export async function ask(a: Agent, messages: ChatMsg[], hint?: ChatHint, extraSystem = ''): Promise<ChatResult> {
  try {
    const system = extraSystem ? `${persona(a)}\n\n${extraSystem}` : persona(a);
    return await adapterFor(a).chat(system, messages, hint);
  } catch (e) {
    if (agents.has(a.id)) {
      rt(a.id).problemAt = Date.now();
      setState(a, { status: 'problem', taskLabel: errText(e).slice(0, 140), progress: 0 });
      logError(a.officeId, `Agente ${a.name}`, e);
    }
    throw e;
  }
}

// ---------- Cadastro ----------
const DEFAULT_APPEARANCE: Appearance = {
  skin: '#e0ac84', hair: 'short', hairColor: '#2b1d16', top: '#6d28d9', bottom: '#1f2937',
  accessory: 'none', uniform: false, build: 'regular',
};

function applyInput(a: Agent, input: Partial<AgentInput>, creating: boolean): void {
  const str = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
  if (input.name !== undefined || creating) {
    const name = str(input.name, 60);
    if (!name) throw new HttpError(400, 'Informe o nome do agente.');
    a.name = name;
  }
  if (input.photo !== undefined) {
    if (input.photo && !String(input.photo).startsWith('data:image/')) throw new HttpError(400, 'A fotografia deve ser uma imagem (dataURL).');
    a.photo = input.photo || null;
  }
  if (input.role !== undefined) a.role = str(input.role, 80);
  if (input.specialty !== undefined) a.specialty = str(input.specialty, 200);
  if (input.personality !== undefined) a.personality = str(input.personality, 600);
  if (input.backstory !== undefined) a.backstory = str(input.backstory, 1200);
  if (input.goals !== undefined) a.goals = str(input.goals, 600);
  if (input.department !== undefined || creating) {
    const office = mustGetOffice(a.officeId);
    const dep = str(input.department, 80);
    if (!office.layout.rooms.some((r) => r.id === dep)) throw new HttpError(400, 'Escolha um departamento (sala) existente no escritório.');
    a.department = dep;
  }
  if (input.duties !== undefined) {
    if (!Array.isArray(input.duties)) throw new HttpError(400, 'Responsabilidades inválidas.');
    a.duties = DUTIES.filter((d) => input.duties!.includes(d));
  }
  if (input.appearance && typeof input.appearance === 'object') a.appearance = { ...a.appearance, ...input.appearance };
  if (input.permissions && typeof input.permissions === 'object') {
    const p = input.permissions;
    a.permissions = {
      canPublish: !!(p.canPublish ?? a.permissions.canPublish),
      canChatWithAgents: !!(p.canChatWithAgents ?? a.permissions.canChatWithAgents),
      canUseWeb: !!(p.canUseWeb ?? a.permissions.canUseWeb),
    };
  }
  if (input.connection && typeof input.connection === 'object') {
    const c = input.connection;
    const provider = (c.provider ?? a.connection.provider) as ProviderKind;
    if (!PROVIDERS.includes(provider)) throw new HttpError(400, `Provedor inválido. Use um de: ${PROVIDERS.join(', ')}.`);
    const secretEnv = c.secretEnv !== undefined ? str(c.secretEnv, 80) : a.connection.secretEnv;
    if (secretEnv && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(secretEnv)) throw new HttpError(400, 'Nome de variável de ambiente inválido.');
    a.connection = {
      provider,
      model: c.model !== undefined ? str(c.model, 120) : a.connection.model,
      baseUrl: c.baseUrl !== undefined ? str(c.baseUrl, 500) : a.connection.baseUrl,
      secretEnv,
      hasSecret: a.connection.hasSecret,
    };
  }
}

function storeSecret(a: Agent, secret: unknown): void {
  if (secret === undefined) return; // preserva o existente
  const s = String(secret ?? '').trim();
  agentsRepo.setSecret(a.id, s ? encryptSecret(s) : null);
  a.connection.hasSecret = !!s;
}

/** Cria um agente 'external' a partir do primeiro evento de ingestão (sem custo e sem teste de conexão). */
export function registerExternalAgent(officeId: string, name: string, role: string, department: string, appearance: Appearance): Agent {
  const a: Agent = {
    id: uid(), officeId, name, photo: null, role, specialty: '', personality: '', backstory: '', goals: '',
    department, duties: [], appearance,
    connection: { provider: 'external', model: '', baseUrl: '', hasSecret: false, secretEnv: '' },
    health: healthFail('Aguardando o primeiro sinal do agente'),
    permissions: { canPublish: false, canChatWithAgents: false, canUseWeb: false },
    status: 'offline', mood: 'neutral', energy: 100, productivity: 50, taskLabel: '', progress: 0,
    location: { kind: 'desk' }, relationships: {}, tasksDone: 0, createdAt: Date.now(),
  };
  agents.set(a.id, a);
  agentsRepo.save(a);
  return a;
}

export async function createAgent(officeId: string, input: AgentInput): Promise<Agent> {
  const office = mustGetOffice(officeId);
  if (!input || typeof input !== 'object') throw new HttpError(400, 'Dados do agente ausentes.');
  const count = listAgents(officeId).length;
  const max = maxAgentsForLevel(office.stats.level);
  if (count >= max) throw new HttpError(400, `O escritório nível ${office.stats.level} comporta ${max} agentes. Suba de nível para contratar mais.`);
  if (office.stats.money < HIRE_COST) throw new HttpError(400, `Dinheiro insuficiente: contratar custa $${HIRE_COST} e o caixa tem $${office.stats.money}.`);

  const a: Agent = {
    id: uid(), officeId, name: '', photo: null, role: '', specialty: '', personality: '', backstory: '', goals: '',
    department: '', duties: [], appearance: { ...DEFAULT_APPEARANCE },
    connection: { provider: 'demo', model: '', baseUrl: '', hasSecret: false, secretEnv: '' },
    health: healthFail('Conexão ainda não testada.'),
    permissions: { canPublish: false, canChatWithAgents: true, canUseWeb: true },
    status: 'offline', mood: 'neutral', energy: 100, productivity: 50, taskLabel: '', progress: 0,
    location: { kind: 'desk' }, relationships: {}, tasksDone: 0, createdAt: Date.now(),
  };
  applyInput(a, input, true);
  agents.set(a.id, a);
  agentsRepo.save(a);
  storeSecret(a, input.connection?.secret);
  updateOffice(officeId, (o) => { o.stats.money -= HIRE_COST; });
  await checkHealth(a);
  touch(a, true);
  return a;
}

export async function updateAgent(id: string, input: Partial<AgentInput>): Promise<Agent> {
  const a = mustGetAgent(id);
  if (!input || typeof input !== 'object') throw new HttpError(400, 'Dados do agente ausentes.');
  const draft: Agent = structuredClone(a);
  applyInput(draft, input, false); // valida antes de alterar o agente vivo
  const connectionChanged = !!input.connection;
  Object.assign(a, {
    name: draft.name, photo: draft.photo, role: draft.role, specialty: draft.specialty, personality: draft.personality,
    backstory: draft.backstory, goals: draft.goals, department: draft.department, duties: draft.duties,
    appearance: draft.appearance, permissions: draft.permissions, connection: draft.connection,
  });
  if (input.connection) storeSecret(a, input.connection.secret);
  if (connectionChanged) await checkHealth(a);
  touch(a, true);
  return a;
}

export function removeAgent(id: string): void {
  const a = mustGetAgent(id);
  agents.delete(id);
  runtimes.delete(id);
  agentsRepo.remove(id);
  for (const other of listAgents(a.officeId)) {
    if (id in other.relationships) { delete other.relationships[id]; touch(other, true); }
  }
  broadcast(a.officeId, { type: 'agent.remove', agentId: id });
}

export function removeOfficeAgents(officeId: string): void {
  for (const a of listAgents(officeId)) { agents.delete(a.id); runtimes.delete(a.id); }
}

export function bumpRelationship(a: Agent, b: Agent, delta = 5): void {
  a.relationships[b.id] = Math.min(100, (a.relationships[b.id] ?? 50) + delta);
  b.relationships[a.id] = Math.min(100, (b.relationships[a.id] ?? 50) + delta);
}

// ---------- Conversa direta com o usuário ----------
export async function chatWithUser(a: Agent, text: string): Promise<{ conversationId: string; reply: ChatMessage }> {
  const msg = String(text ?? '').trim();
  if (!msg) throw new HttpError(400, 'Escreva uma mensagem.');
  if (isExternal(a)) throw new HttpError(409, EXTERNAL_CHAT_ERROR);
  if (!a.health.ok) throw new HttpError(409, `${a.name} não está conectado: ${a.health.detail}`);

  const conv = conversationsRepo.userConversation(a.officeId, a.id)
    ?? conversationsRepo.create(a.officeId, 'user', `Conversa com ${a.name}`, [a.id]);
  const history: ChatMsg[] = conversationsRepo.messages(conv.id, 20)
    .map((m) => ({ role: m.from === 'user' ? 'user' as const : 'assistant' as const, content: m.text }));
  // provedores exigem que a conversa comece pelo usuário
  while (history.length && history[0].role !== 'user') history.shift();

  const userMsg = conversationsRepo.addMessage(conv.id, 'user', 'Você', msg, false);
  broadcast(a.officeId, { type: 'conversation.message', message: userMsg });

  const r = rt(a.id);
  const wasFree = !r.busy;
  r.chatting++;
  if (wasFree) setState(a, { status: 'talking', taskLabel: 'Conversando com você' });
  try {
    const res = await ask(a, [...history, { role: 'user', content: msg }], { kind: 'chat' },
      'Você está conversando diretamente com o responsável pela empresa.');
    const reply = conversationsRepo.addMessage(conv.id, a.id, a.name, res.text, res.simulated);
    broadcast(a.officeId, { type: 'conversation.message', message: reply });
    addMemory(a, 'chat', `Conversa com o responsável. Ele disse: "${msg.slice(0, 200)}". Respondi: "${res.text.slice(0, 300)}"`);
    if (wasFree && a.status === 'talking') setState(a, { status: 'idle', taskLabel: '' });
    return { conversationId: conv.id, reply };
  } catch (e) {
    throw new HttpError(502, `${a.name} não conseguiu responder: ${errText(e)}`);
  } finally {
    r.chatting = Math.max(0, r.chatting - 1);
  }
}
