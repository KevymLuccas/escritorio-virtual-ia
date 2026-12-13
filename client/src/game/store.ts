import { create } from 'zustand';
import type {
  Agent, ChatMessage, Conversation, FurnitureType, Layout, Notification, Office, ServerEvent, Session, Story,
} from '../../../shared/types.ts';
import { STAGE_LABEL, STATUS_LABEL } from '../../../shared/types.ts';
import type { Activity, AgentStatus } from '../../../shared/types.ts';
import { api, connectRealtime } from './api.ts';

/** Linha do log ao vivo (painel de atividade). */
export interface FeedItem {
  id: string;
  ts: number;
  kind: 'status' | 'speech' | 'story' | 'note';
  agentId?: string;
  agentName?: string;
  status?: AgentStatus;
  text: string;
}

export type Panel = null | 'hire' | 'build' | 'news' | 'talks' | 'settings' | 'security';
export type Quality = 'high' | 'low';
export type WallsMode = 'cutaway' | 'up' | 'down';

export interface BuildState {
  draft: Layout;
  cost: number;
  placing: FurnitureType | null;
  placeRot: number;
  selFurniture: string | null;
  selRoom: string | null;
}

interface State {
  session: Session | null;
  needLogin: boolean;
  bootError: string;
  offices: Office[];
  office: Office | null;
  agents: Record<string, Agent>;
  stories: Story[];
  conversations: Conversation[];
  liveMessages: Record<string, ChatMessage[]>; // por conversa, recebidas em tempo real
  bubbles: Record<string, { text: string; until: number }>;
  notifications: Notification[];
  feed: FeedItem[];
  activityOpen: boolean;
  online: boolean;
  panel: Panel;
  selectedAgent: string | null;
  editingAgent: string | null;
  build: BuildState | null;
  quality: Quality;
  walls: WallsMode;
  city: boolean; // prédio e cidade ao redor

  boot: () => Promise<void>;
  openOffice: (id: string) => Promise<void>;
  setPanel: (p: Panel) => void;
  selectAgent: (id: string | null) => void;
  notify: (kind: Notification['kind'], text: string) => void;
  dismiss: (id: string) => void;
  setBuild: (fn: (b: BuildState) => BuildState) => void;
  saveBuild: () => Promise<void>;
  set: (p: Partial<State>) => void;
}

let disconnect: (() => void) | null = null;

// Preferências visuais ficam neste navegador.
const VIEW_KEY = 'vao_view';
function savedView(): Partial<{ quality: Quality; walls: WallsMode; city: boolean }> {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}');
    return {
      ...(v.quality === 'high' || v.quality === 'low' ? { quality: v.quality } : {}),
      ...(['cutaway', 'up', 'down'].includes(v.walls) ? { walls: v.walls } : {}),
      ...(typeof v.city === 'boolean' ? { city: v.city } : {}),
    };
  } catch { return {}; }
}

const isMobile = typeof window !== 'undefined' && (window.innerWidth < 820 || matchMedia('(pointer: coarse)').matches);

export const useGame = create<State>((set, get) => ({
  session: null,
  needLogin: false,
  bootError: '',
  offices: [],
  office: null,
  agents: {},
  stories: [],
  conversations: [],
  liveMessages: {},
  bubbles: {},
  notifications: [],
  feed: [],
  activityOpen: !isMobile,
  online: false,
  panel: null,
  selectedAgent: null,
  editingAgent: null,
  build: null,
  quality: 'low',
  walls: 'up',
  city: true,
  ...savedView(),

  set: (p) => set(p),

  boot: async () => {
    try {
      const session = await api<Session>('GET', '/session');
      set({ session, needLogin: false, bootError: '' });
      const offices = await api<Office[]>('GET', '/offices');
      set({ offices });
      let last = '';
      try { last = localStorage.getItem('vao_office') || ''; } catch { /* sem storage */ }
      const target = session.officeId || offices.find((o) => o.id === last)?.id || offices[0]?.id;
      if (target) await get().openOffice(target);
    } catch (e: any) {
      if (e.status === 401) set({ needLogin: true });
      else set({ bootError: e.message || 'Falha ao iniciar' });
    }
  },

  openOffice: async (id) => {
    disconnect?.();
    const [office, agents, stories, conversations] = await Promise.all([
      api<Office>('GET', `/offices/${id}`),
      api<Agent[]>('GET', `/offices/${id}/agents`),
      api<Story[]>('GET', `/offices/${id}/stories`),
      api<Conversation[]>('GET', `/offices/${id}/conversations`),
    ]);
    try { localStorage.setItem('vao_office', id); } catch { /* sem storage */ }
    set({
      office, stories, conversations, liveMessages: {}, bubbles: {}, build: null, selectedAgent: null, panel: null, feed: [],
      agents: Object.fromEntries(agents.map((a) => [a.id, a])),
    });
    // histórico recente de cada agente alimenta o log logo na abertura
    Promise.all(agents.map((a) => api<{ activities: Activity[] }>('GET', `/agents/${a.id}/detail`)
      .then((d) => d.activities.slice(0, 25).map((x): FeedItem => ({ id: x.id, ts: x.ts, kind: 'status', agentId: a.id, agentName: a.name, status: x.status, text: x.label || STATUS_LABEL[x.status] })))
      .catch(() => [] as FeedItem[])))
      .then((lists) => { if (get().office?.id === id) pushFeed(...lists.flat()); });
    disconnect = connectRealtime(id, (e) => handleEvent(e), (online) => set({ online }));
  },

  setPanel: (panel) => {
    const s = get();
    if (panel === 'build' && s.office && !s.build) {
      set({
        panel, selectedAgent: null,
        build: { draft: structuredClone(s.office.layout), cost: 0, placing: null, placeRot: 0, selFurniture: null, selRoom: null },
      });
    } else if (panel !== 'build' && s.build) {
      set({ panel, build: null });
    } else set({ panel, editingAgent: panel === 'hire' ? s.editingAgent : null, selectedAgent: panel ? null : s.selectedAgent });
  },

  // painel do agente e painéis centrais não ficam abertos juntos (um cobriria o outro)
  selectAgent: (id) => { const s = get(); set(id && s.panel && s.panel !== 'build' ? { selectedAgent: id, panel: null, editingAgent: null } : { selectedAgent: id }); },

  notify: (kind, text) => {
    const n: Notification = { id: Math.random().toString(36).slice(2), kind, text, ts: Date.now() };
    set({ notifications: [n, ...get().notifications].slice(0, 30) });
  },
  dismiss: (id) => set({ notifications: get().notifications.filter((n) => n.id !== id) }),

  setBuild: (fn) => { const b = get().build; if (b) set({ build: fn(b) }); },

  saveBuild: async () => {
    const { build, office, notify } = get();
    if (!build || !office) return;
    try {
      const updated = await api<Office>('PUT', `/offices/${office.id}/layout`, { layout: build.draft, cost: build.cost });
      set({ office: updated, build: null, panel: null });
      notify('success', 'Layout do escritório salvo.');
    } catch (e: any) { notify('error', e.message); }
  },
}));

function pushFeed(...items: FeedItem[]) {
  if (!items.length) return;
  const cur = useGame.getState().feed;
  const seen = new Set(cur.map((f) => f.id));
  const merged = [...items.filter((i) => !seen.has(i.id)), ...cur].sort((a, b) => b.ts - a.ts).slice(0, 300);
  useGame.setState({ feed: merged });
}
const fid = () => Math.random().toString(36).slice(2);

function handleEvent(e: ServerEvent) {
  let s = useGame.getState();
  switch (e.type) {
    case 'agent.update': {
      const prev = s.agents[e.agent.id];
      const a = e.agent;
      if (!prev) pushFeed({ id: fid(), ts: Date.now(), kind: 'note', agentId: a.id, agentName: a.name, status: a.status, text: 'entrou no escritório' });
      else if (prev.status !== a.status || (a.taskLabel && prev.taskLabel !== a.taskLabel)) {
        pushFeed({ id: fid(), ts: Date.now(), kind: 'status', agentId: a.id, agentName: a.name, status: a.status, text: a.taskLabel || STATUS_LABEL[a.status] });
      }
      s = useGame.getState();
      useGame.setState({ agents: { ...s.agents, [e.agent.id]: e.agent } });
      break;
    }
    case 'agent.remove': {
      const agents = { ...s.agents };
      delete agents[e.agentId];
      useGame.setState({ agents, selectedAgent: s.selectedAgent === e.agentId ? null : s.selectedAgent });
      break;
    }
    case 'office.update':
      if (s.office?.id === e.office.id) useGame.setState({ office: e.office });
      break;
    case 'story.update': {
      const before = s.stories.find((x) => x.id === e.story.id);
      if (!before || before.stage !== e.story.stage) {
        pushFeed({ id: fid(), ts: Date.now(), kind: 'story', text: `${e.story.title || e.story.topic || 'Nova pauta'} → ${STAGE_LABEL[e.story.stage]}` });
        s = useGame.getState();
      }
      const rest = s.stories.filter((x) => x.id !== e.story.id);
      useGame.setState({ stories: [e.story, ...rest].sort((a, b) => b.createdAt - a.createdAt) });
      break;
    }
    case 'conversation.update': {
      const { messages: _m, ...conv } = e.conversation;
      const rest = s.conversations.filter((x) => x.id !== conv.id);
      useGame.setState({ conversations: [conv, ...rest].sort((a, b) => b.startedAt - a.startedAt) });
      break;
    }
    case 'conversation.message': {
      const m = e.message;
      const list = s.liveMessages[m.conversationId] ?? [];
      if (list.some((x) => x.id === m.id)) break;
      pushFeed({ id: m.id, ts: m.ts, kind: 'speech', agentId: m.from === 'user' ? undefined : m.from, agentName: m.fromName, text: m.text });
      s = useGame.getState();
      const patch: Partial<State> = { liveMessages: { ...s.liveMessages, [m.conversationId]: [...list, m] } };
      if (m.from !== 'user') {
        patch.bubbles = { ...s.bubbles, [m.from]: { text: m.text.slice(0, 140) + (m.text.length > 140 ? '…' : ''), until: Date.now() + Math.min(12000, 3500 + Math.min(m.text.length, 140) * 55) } };
      }
      useGame.setState(patch);
      break;
    }
    case 'notification':
      pushFeed({ id: e.notification.id, ts: e.notification.ts, kind: 'note', text: e.notification.text });
      s = useGame.getState();
      useGame.setState({ notifications: [e.notification, ...s.notifications].slice(0, 30) });
      break;
  }
}

export const isAdmin = () => useGame.getState().session?.role === 'admin';
if (import.meta.env.DEV) (window as any).__vao = useGame;

// grava as preferências visuais sempre que mudam
useGame.subscribe((s, prev) => {
  if (s.quality === prev.quality && s.walls === prev.walls && s.city === prev.city) return;
  try { localStorage.setItem(VIEW_KEY, JSON.stringify({ quality: s.quality, walls: s.walls, city: s.city })); } catch { /* sem storage */ }
});
