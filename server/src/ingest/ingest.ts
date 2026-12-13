// Ingestão: agentes que trabalham em outro sistema (provider 'external') reportam a própria atividade.
// O escritório apenas mostra o que eles informam; nada aqui chama IA nem inventa estado.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Agent, AgentStatus, Appearance, Office, RoomType } from '../../../shared/types.ts';
import { conversationsRepo, ingestTokensRepo } from '../db/repos.ts';
import { broadcast } from '../realtime/hub.ts';
import { HttpError } from '../auth/auth.ts';
import { mustGetOffice } from '../offices.ts';
import { addMemory, isExternal, listAgents, registerExternalAgent, rt, setState, touch } from '../agents/manager.ts';
import { externalHealth } from '../agents/adapters/external.ts';
import { roomOfType } from '../agents/dialogue.ts';
import { addAffinity, holdPlace } from '../agents/social.ts';

export const MAX_EVENTS_PER_CALL = 50;
export const RATE_LIMIT_PER_MIN = 300;
const LIMITS = { agent: 60, role: 80, department: 80, task: 200, say: 600, memory: 600 };

const STATUSES: AgentStatus[] = ['working', 'researching', 'writing', 'reviewing', 'publishing', 'talking', 'meeting', 'resting', 'idle', 'problem', 'offline'];
const WORK = new Set<AgentStatus>(['working', 'researching', 'writing', 'reviewing', 'publishing']);

// ---------- Token por escritório ----------
const newToken = (): string => `ing_${randomBytes(24).toString('hex')}`;
const digest = (s: string): Buffer => createHash('sha256').update(s).digest();

export function getIngestToken(officeId: string): string {
  mustGetOffice(officeId);
  let token = ingestTokensRepo.get(officeId);
  if (!token) { token = newToken(); ingestTokensRepo.set(officeId, token); }
  return token;
}

export function rotateIngestToken(officeId: string): string {
  mustGetOffice(officeId);
  const token = newToken();
  ingestTokensRepo.set(officeId, token);
  return token;
}

/** Descobre o escritório de um token, comparando em tempo constante com todos os tokens. */
export function officeForIngestToken(token: string): string | null {
  if (!token) return null;
  const given = digest(token);
  let found: string | null = null;
  for (const row of ingestTokensRepo.all()) {
    if (timingSafeEqual(given, digest(row.token))) found = row.officeId;
  }
  return found;
}

// ---------- Limite de taxa (em memória, por token) ----------
const windows = new Map<string, { start: number; count: number }>();

export function consumeRate(key: string, events: number, now = Date.now()): boolean {
  let w = windows.get(key);
  if (!w || now - w.start >= 60000) { w = { start: now, count: 0 }; windows.set(key, w); }
  if (w.count + events > RATE_LIMIT_PER_MIN) return false;
  w.count += events;
  return true;
}

// ---------- Eventos ----------
export interface CleanEvent {
  agent: string; role?: string; department?: string; status?: AgentStatus; task?: string;
  progress?: number; say?: string; to?: string; memory?: string; at?: string;
}

const text = (v: unknown, max: number): string | undefined =>
  (v === undefined || v === null ? undefined : String(v).trim().slice(0, max));

/** Valida e limita um evento. Lança HttpError 400 com o campo exato que está errado. */
export function cleanEvent(raw: unknown): CleanEvent {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(400, 'Cada evento deve ser um objeto JSON com ao menos o campo "agent".');
  const r = raw as Record<string, unknown>;
  const agent = text(r.agent, LIMITS.agent);
  if (!agent) throw new HttpError(400, 'Campo "agent" (nome do agente) é obrigatório.');
  const ev: CleanEvent = { agent };
  if (r.status !== undefined && r.status !== null) {
    if (!STATUSES.includes(r.status as AgentStatus)) throw new HttpError(400, `Status inválido: "${String(r.status).slice(0, 40)}". Use um de: ${STATUSES.join(', ')}.`);
    ev.status = r.status as AgentStatus;
  }
  if (r.progress !== undefined && r.progress !== null) {
    const p = Number(r.progress);
    if (!Number.isFinite(p)) throw new HttpError(400, 'Campo "progress" deve ser um número entre 0 e 1.');
    ev.progress = Math.max(0, Math.min(1, p));
  }
  ev.role = text(r.role, LIMITS.role);
  ev.department = text(r.department, LIMITS.department);
  ev.task = text(r.task, LIMITS.task);
  ev.say = text(r.say, LIMITS.say);
  ev.to = text(r.to, LIMITS.agent);
  ev.memory = text(r.memory, LIMITS.memory);
  ev.at = text(r.at, 60);
  return ev;
}

const norm = (s: string): string => s.trim().toLowerCase();

/** Sala por id, nome ou tipo. Retorna null se nada casar. */
export function matchRoom(office: Office, department: string | undefined): string | null {
  if (!department) return null;
  const d = norm(department);
  const rooms = office.layout.rooms;
  const hit = rooms.find((r) => r.id === department) ?? rooms.find((r) => norm(r.name) === d) ?? rooms.find((r) => r.type === d);
  if (hit) return hit.id;
  // apelidos: o mesmo papel tem nomes diferentes conforme o modelo do escritório
  for (const t of ALIASES[d] ?? []) { const r = rooms.find((x) => x.type === t); if (r) return r.id; }
  return null;
}

const ALIASES: Record<string, string[]> = {
  tech: ['dev'], dev: ['tech'], desenvolvimento: ['dev', 'tech'], engineering: ['dev', 'tech'], engenharia: ['dev', 'tech'],
  ia: ['ai'], ml: ['ai'], data: ['ai'], dados: ['ai'],
  devops: ['servers'], infra: ['servers'], ops: ['servers'],
  product: ['design'], produto: ['design'], ux: ['design'],
  support: ['reception'], suporte: ['reception'], atendimento: ['reception'],
};

/** Lugares do dia a dia aceitos em "at", além de nome/tipo de sala. */
const AT_ALIASES: Record<string, RoomType[]> = {
  copa: ['cafeteria', 'kitchen'], cozinha: ['cafeteria', 'kitchen'], cafe: ['cafeteria', 'kitchen'], 'café': ['cafeteria', 'kitchen'], coffee: ['cafeteria', 'kitchen'],
  agua: ['cafeteria', 'kitchen'], 'água': ['cafeteria', 'kitchen'], bebedouro: ['cafeteria', 'kitchen'], almoco: ['cafeteria', 'kitchen'], 'almoço': ['cafeteria', 'kitchen'], lanche: ['cafeteria', 'kitchen'],
  banheiro: ['restroom'], wc: ['restroom'], restroom: ['restroom'],
  recepcao: ['reception'], 'recepção': ['reception'], elevador: ['elevator'], elevadores: ['elevator'], saida: ['elevator'], 'saída': ['elevator'],
  reuniao: ['meeting'], 'reunião': ['meeting'], descanso: ['lounge', 'cafeteria'],
};

/** Sala onde nasce um agente sem departamento reconhecido. */
export function homeRoom(office: Office): string {
  return roomOfType(office, ['dev', 'newsroom', 'tech', 'ai']) ?? office.layout.rooms[0]?.id ?? '';
}

const SKINS = ['#f1c9a5', '#e0ac84', '#c68958', '#a5673f', '#7a4a2a', '#5a3620'];
const HAIR_COLORS = ['#1b1b1f', '#2b1d16', '#5a3825', '#8b5a2b', '#c9a227', '#b0413e', '#64748b', '#d4d4d8'];
const TOPS = ['#64748b', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6', '#64748b'];
const BOTTOMS = ['#1f2937', '#111827', '#4e5056', '#3f3f46', '#1e3a5f'];
const HAIRS: Appearance['hair'][] = ['short', 'long', 'bun', 'spiky', 'cap', 'bald'];
const ACCESSORIES: Appearance['accessory'][] = ['none', 'glasses', 'headphones', 'badge'];
const BUILDS: Appearance['build'][] = ['regular', 'slim', 'broad'];

/** Aparência determinística pelo nome: o mesmo agente sempre nasce igual, e agentes diferentes variam. */
export function appearanceFor(name: string): Appearance {
  const h = createHash('sha256').update(norm(name)).digest();
  const pick = <T>(list: T[], i: number): T => list[h[i] % list.length];
  return {
    skin: pick(SKINS, 0), hair: pick(HAIRS, 1), hairColor: pick(HAIR_COLORS, 2), top: pick(TOPS, 3),
    bottom: pick(BOTTOMS, 4), accessory: pick(ACCESSORIES, 5), uniform: false, build: pick(BUILDS, 6),
  };
}

function locationFor(office: Office, status: AgentStatus): Agent['location'] {
  const roomId = status === 'meeting' ? roomOfType(office, ['meeting'])
    : status === 'resting' ? roomOfType(office, ['cafeteria', 'lounge']) : null;
  return roomId ? { kind: 'room', roomId } : { kind: 'desk' };
}

/** Fecha as conversas abertas por um agente externo (chamado quando o sinal some). */
export function closeExternalConversations(a: Agent): void {
  for (const c of conversationsRepo.activeByAgent(a.officeId, a.id)) {
    conversationsRepo.setActive(c.id, false);
    broadcast(a.officeId, { type: 'conversation.update', conversation: { ...c, active: false } });
  }
}

/** Aplica um evento já validado. Lança HttpError 409 se o nome pertence a um agente não-external. */
export function applyEvent(officeId: string, ev: CleanEvent): { name: string; id: string } {
  const office = mustGetOffice(officeId);
  const all = listAgents(officeId);
  let a = all.find((x) => norm(x.name) === norm(ev.agent)) ?? null;

  if (a && !isExternal(a)) {
    throw new HttpError(409, `"${a.name}" é um agente comandado pelo próprio escritório (provedor ${a.connection.provider}); eventos de ingestão só podem alterar agentes do tipo external. Use outro nome.`);
  }
  if (!a) {
    const department = matchRoom(office, ev.department) ?? homeRoom(office);
    a = registerExternalAgent(officeId, ev.agent, ev.role || 'Agente', department, appearanceFor(ev.agent));
  } else {
    if (ev.role) a.role = ev.role;
    const dep = matchRoom(office, ev.department);
    if (dep) a.department = dep;
  }

  const now = Date.now();
  rt(a.id).lastSignal = now;
  a.health = externalHealth(now, now);

  const prev = a.status;
  // sem status explícito, um sinal de um agente que estava offline o traz de volta
  const status: AgentStatus = ev.status ?? (prev === 'offline' ? (ev.task ? 'working' : 'idle') : prev);
  const patch: Parameters<typeof setState>[1] = {};
  if (status !== prev) { patch.status = status; patch.location = locationFor(office, status); }
  // "at": o próprio agente diz onde está (copa, banheiro, recepção, sala de um colega…); "mesa" volta para a mesa
  if (ev.at) {
    const where = norm(ev.at);
    const roomId = AT_ALIASES[where] ? roomOfType(office, AT_ALIASES[where]) : matchRoom(office, ev.at);
    if (['mesa', 'desk', 'posto'].includes(where)) patch.location = { kind: 'desk' };
    else if (roomId) { patch.location = { kind: 'room', roomId }; holdPlace(a.id, 10 * 60_000); }
  }
  if (ev.task !== undefined) patch.taskLabel = ev.task;
  else if (status === 'idle' && prev !== 'idle') patch.taskLabel = '';
  if (ev.progress !== undefined) patch.progress = ev.progress;
  else if (status !== prev) patch.progress = 0;
  if (WORK.has(prev) && status === 'idle') a.tasksDone++;
  a.mood = status === 'problem' ? 'stressed' : WORK.has(status) ? 'focused' : 'neutral';
  setState(a, patch);

  if (ev.memory) addMemory(a, 'fact', ev.memory);

  if (ev.say) {
    const other = ev.to ? all.find((x) => x.id !== a!.id && norm(x.name) === norm(ev.to!)) ?? null : null;
    const title = other ? [a.name, other.name].sort((x, y) => x.localeCompare(y)).join(' e ') : `Atividade de ${a.name}`;
    const participants = other ? [a.id, other.id] : [a.id];
    let conv = conversationsRepo.findActive(officeId, 'agents', title, participants);
    if (!conv) {
      conv = conversationsRepo.create(officeId, 'agents', title, participants);
      broadcast(officeId, { type: 'conversation.update', conversation: conv });
    }
    if (other) addAffinity(a, other, 2); // conversa real entre dois agentes aproxima os dois
    const message = conversationsRepo.addMessage(conv.id, a.id, a.name, ev.say, false);
    broadcast(officeId, { type: 'conversation.message', message });
  }

  touch(a, true);
  return { name: a.name, id: a.id };
}
