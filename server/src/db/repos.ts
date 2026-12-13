// Repositórios: acesso ao banco, sem regra de negócio.
import type {
  Office, Agent, Memory, Activity, Conversation, ChatMessage, Story, ErrorLog, Role, AgentStatus,
} from '../../../shared/types.ts';
import { all, one, run, uid } from './database.ts';

// ---------- Escritórios ----------
export const officesRepo = {
  list: (): Office[] => all('SELECT data FROM offices ORDER BY created_at').map((r) => JSON.parse(r.data)),
  get: (id: string): Office | null => {
    const r = one('SELECT data FROM offices WHERE id = ?', id);
    return r ? JSON.parse(r.data) : null;
  },
  save: (o: Office): void => run(
    'INSERT INTO offices (id, data, created_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    o.id, JSON.stringify(o), o.createdAt),
  remove: (id: string): void => {
    const agentIds = all('SELECT id FROM agents WHERE office_id = ?', id).map((r) => r.id as string);
    for (const a of agentIds) agentsRepo.remove(a);
    run('DELETE FROM messages WHERE conversation_id IN (SELECT id FROM conversations WHERE office_id = ?)', id);
    run('DELETE FROM conversations WHERE office_id = ?', id);
    run('DELETE FROM stories WHERE office_id = ?', id);
    run('DELETE FROM error_logs WHERE office_id = ?', id);
    run('DELETE FROM sessions WHERE office_id = ?', id);
    run('DELETE FROM ingest_tokens WHERE office_id = ?', id);
    run('DELETE FROM offices WHERE id = ?', id);
  },
};

// ---------- Agentes ----------
export const agentsRepo = {
  all: (): { agent: Agent; secret: string | null }[] =>
    all('SELECT data, secret FROM agents ORDER BY created_at').map((r) => ({ agent: JSON.parse(r.data), secret: r.secret ?? null })),
  save: (a: Agent): void => run(
    'INSERT INTO agents (id, office_id, data, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
    a.id, a.officeId, JSON.stringify(a), a.createdAt),
  setSecret: (id: string, enc: string | null): void => run('UPDATE agents SET secret = ? WHERE id = ?', enc, id),
  getSecret: (id: string): string | null => (one('SELECT secret FROM agents WHERE id = ?', id)?.secret as string) ?? null,
  remove: (id: string): void => {
    run('DELETE FROM memories WHERE agent_id = ?', id);
    run('DELETE FROM activities WHERE agent_id = ?', id);
    run('DELETE FROM agents WHERE id = ?', id);
  },
};

// ---------- Memória e atividades ----------
export const memoriesRepo = {
  add: (agentId: string, kind: Memory['kind'], content: string): Memory => {
    const m: Memory = { id: uid(), agentId, kind, content, ts: Date.now() };
    run('INSERT INTO memories (id, agent_id, kind, content, ts) VALUES (?, ?, ?, ?, ?)', m.id, agentId, kind, content, m.ts);
    return m;
  },
  recent: (agentId: string, limit = 50): Memory[] =>
    all('SELECT * FROM memories WHERE agent_id = ? ORDER BY ts DESC LIMIT ?', agentId, limit)
      .map((r) => ({ id: r.id, agentId: r.agent_id, kind: r.kind, content: r.content, ts: r.ts })),
  clear: (agentId: string): void => run('DELETE FROM memories WHERE agent_id = ?', agentId),
};

export const activitiesRepo = {
  add: (agentId: string, status: AgentStatus, label: string): void => {
    run('INSERT INTO activities (id, agent_id, status, label, ts) VALUES (?, ?, ?, ?, ?)', uid(), agentId, status, label, Date.now());
    // mantém o histórico enxuto
    run(`DELETE FROM activities WHERE agent_id = ? AND id NOT IN
         (SELECT id FROM activities WHERE agent_id = ? ORDER BY ts DESC LIMIT 200)`, agentId, agentId);
  },
  recent: (agentId: string, limit = 50): Activity[] =>
    all('SELECT * FROM activities WHERE agent_id = ? ORDER BY ts DESC LIMIT ?', agentId, limit)
      .map((r) => ({ id: r.id, agentId: r.agent_id, status: r.status, label: r.label, ts: r.ts })),
};

// ---------- Conversas ----------
const toConv = (r: any): Conversation => ({
  id: r.id, officeId: r.office_id, kind: r.kind, title: r.title,
  participants: JSON.parse(r.participants), active: !!r.active, startedAt: r.started_at,
});
const toMsg = (r: any): ChatMessage => ({
  id: r.id, conversationId: r.conversation_id, from: r.from_id, fromName: r.from_name,
  text: r.text, ts: r.ts, simulated: !!r.simulated,
});

export const conversationsRepo = {
  create: (officeId: string, kind: Conversation['kind'], title: string, participants: string[]): Conversation => {
    const c: Conversation = { id: uid(), officeId, kind, title, participants, active: true, startedAt: Date.now() };
    run('INSERT INTO conversations (id, office_id, kind, title, participants, active, started_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
      c.id, officeId, kind, title, JSON.stringify(participants), c.startedAt);
    return c;
  },
  get: (id: string): Conversation | null => {
    const r = one('SELECT * FROM conversations WHERE id = ?', id);
    return r ? toConv(r) : null;
  },
  setActive: (id: string, active: boolean): void => run('UPDATE conversations SET active = ? WHERE id = ?', active ? 1 : 0, id),
  listByOffice: (officeId: string, limit = 100): Conversation[] =>
    all('SELECT * FROM conversations WHERE office_id = ? ORDER BY started_at DESC LIMIT ?', officeId, limit).map(toConv),
  listByAgent: (officeId: string, agentId: string): Conversation[] =>
    conversationsRepo.listByOffice(officeId, 300).filter((c) => c.participants.includes(agentId)).slice(0, 50),
  userConversation: (officeId: string, agentId: string): Conversation | null => {
    const r = all("SELECT * FROM conversations WHERE office_id = ? AND kind = 'user' ORDER BY started_at DESC", officeId)
      .map(toConv).find((c) => c.participants.length === 1 && c.participants[0] === agentId);
    return r ?? null;
  },
  /** Conversa ativa com exatamente esses participantes e título (usada pela ingestão). */
  findActive: (officeId: string, kind: Conversation['kind'], title: string, participants: string[]): Conversation | null => {
    const key = [...participants].sort().join(',');
    return all('SELECT * FROM conversations WHERE office_id = ? AND kind = ? AND active = 1 AND title = ? ORDER BY started_at DESC', officeId, kind, title)
      .map(toConv).find((c) => [...c.participants].sort().join(',') === key) ?? null;
  },
  activeByAgent: (officeId: string, agentId: string): Conversation[] =>
    all("SELECT * FROM conversations WHERE office_id = ? AND active = 1 AND kind != 'user'", officeId).map(toConv).filter((c) => c.participants.includes(agentId)),
  closeAllActive: (): void => run("UPDATE conversations SET active = 0 WHERE active = 1 AND kind != 'user'"),
  addMessage: (conversationId: string, from: string, fromName: string, text: string, simulated: boolean): ChatMessage => {
    const m: ChatMessage = { id: uid(), conversationId, from, fromName, text, ts: Date.now(), simulated };
    run('INSERT INTO messages (id, conversation_id, from_id, from_name, text, ts, simulated) VALUES (?, ?, ?, ?, ?, ?, ?)',
      m.id, conversationId, from, fromName, text, m.ts, simulated ? 1 : 0);
    return m;
  },
  messages: (conversationId: string, limit = 500): ChatMessage[] =>
    all('SELECT * FROM (SELECT * FROM messages WHERE conversation_id = ? ORDER BY ts DESC LIMIT ?) ORDER BY ts ASC', conversationId, limit).map(toMsg),
};

// ---------- Matérias ----------
export const storiesRepo = {
  save: (s: Story): void => run(
    `INSERT INTO stories (id, office_id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    s.id, s.officeId, JSON.stringify(s), s.createdAt, s.updatedAt),
  get: (id: string): Story | null => {
    const r = one('SELECT data FROM stories WHERE id = ?', id);
    return r ? JSON.parse(r.data) : null;
  },
  listByOffice: (officeId: string, limit = 200): Story[] =>
    all('SELECT data FROM stories WHERE office_id = ? ORDER BY created_at DESC LIMIT ?', officeId, limit).map((r) => JSON.parse(r.data)),
  all: (): Story[] => all('SELECT data FROM stories ORDER BY created_at').map((r) => JSON.parse(r.data)),
  setMaterial: (id: string, material: string): void => run('UPDATE stories SET material = ? WHERE id = ?', material, id),
  getMaterial: (id: string): string => (one('SELECT material FROM stories WHERE id = ?', id)?.material as string) ?? '',
};

// ---------- Sessões ----------
export const sessionsRepo = {
  create: (role: Role, officeId: string | null): string => {
    const token = uid().replace(/-/g, '') + uid().replace(/-/g, '');
    run('INSERT INTO sessions (token, role, office_id, created_at) VALUES (?, ?, ?, ?)', token, role, officeId, Date.now());
    return token;
  },
  get: (token: string): { role: Role; officeId: string | null } | null => {
    const r = one('SELECT role, office_id FROM sessions WHERE token = ?', token);
    return r ? { role: r.role, officeId: r.office_id ?? null } : null;
  },
  viewers: (officeId: string): { createdAt: number }[] =>
    all("SELECT created_at FROM sessions WHERE role = 'viewer' AND office_id = ? ORDER BY created_at DESC", officeId).map((r) => ({ createdAt: r.created_at as number })),
  removeViewers: (officeId: string): number => {
    const n = Number(one("SELECT COUNT(*) AS n FROM sessions WHERE role = 'viewer' AND office_id = ?", officeId)?.n ?? 0);
    run("DELETE FROM sessions WHERE role = 'viewer' AND office_id = ?", officeId);
    return n;
  },
  adminCount: (): number => Number(one("SELECT COUNT(*) AS n FROM sessions WHERE role = 'admin'")?.n ?? 0),
  removeAdmins: (): number => {
    const n = Number(one("SELECT COUNT(*) AS n FROM sessions WHERE role = 'admin'")?.n ?? 0);
    run("DELETE FROM sessions WHERE role = 'admin'");
    return n;
  },
};

// ---------- Tokens de ingestão ----------
export const ingestTokensRepo = {
  get: (officeId: string): string | null => (one('SELECT token FROM ingest_tokens WHERE office_id = ?', officeId)?.token as string) ?? null,
  set: (officeId: string, token: string): void => run(
    'INSERT INTO ingest_tokens (office_id, token, created_at) VALUES (?, ?, ?) ON CONFLICT(office_id) DO UPDATE SET token = excluded.token, created_at = excluded.created_at',
    officeId, token, Date.now()),
  createdAt: (officeId: string): number | null => (one('SELECT created_at FROM ingest_tokens WHERE office_id = ?', officeId)?.created_at as number) ?? null,
  all: (): { officeId: string; token: string }[] => all('SELECT office_id, token FROM ingest_tokens').map((r) => ({ officeId: r.office_id, token: r.token })),
};

// ---------- Erros ----------
export const errorsRepo = {
  add: (officeId: string, scope: string, message: string): ErrorLog => {
    const e: ErrorLog = { id: uid(), officeId, scope, message, ts: Date.now() };
    run('INSERT INTO error_logs (id, office_id, scope, message, ts) VALUES (?, ?, ?, ?, ?)', e.id, officeId, scope, message, e.ts);
    return e;
  },
  recent: (officeId: string, limit = 50): ErrorLog[] =>
    all('SELECT * FROM error_logs WHERE office_id = ? ORDER BY ts DESC LIMIT ?', officeId, limit)
      .map((r) => ({ id: r.id, officeId: r.office_id, scope: r.scope, message: r.message, ts: r.ts })),
};
