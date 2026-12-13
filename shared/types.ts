// Contrato compartilhado entre servidor e cliente. Somente tipos e constantes puras.

export type Role = 'admin' | 'viewer';

// ---------- Marca / escritório ----------
export interface Brand {
  companyName: string;
  logo: string | null; // dataURL
  primary: string; // cor neon principal
  secondary: string; // cor de apoio
  background: string; // cor base (escura)
  theme: 'night' | 'cyberpunk' | 'clean' | 'warm';
}

export type RoomType =
  | 'reception' | 'newsroom' | 'tech' | 'studio' | 'sports' | 'entertainment'
  | 'economy' | 'meeting' | 'editing' | 'cafeteria' | 'lounge' | 'servers' | 'generic'
  | 'dev' | 'ai' | 'design' | 'elevator' | 'restroom' | 'kitchen';

export type Side = 'n' | 's' | 'e' | 'w';

export interface Opening {
  side: Side;
  offset: number; // posição ao longo da parede, em tiles a partir do canto
  width: number;
}

export interface Room {
  id: string;
  name: string;
  type: RoomType;
  x: number; // tile do canto noroeste
  z: number;
  w: number; // largura (eixo x)
  d: number; // profundidade (eixo z)
  floor: string; // id do piso (ver FLOORS no cliente)
  wallColor: string;
  lightColor: string;
  lightIntensity: number; // 0..2
  doors: Opening[];
  windows: Opening[];
}

export type FurnitureType =
  | 'desk' | 'chair' | 'sofa' | 'plant' | 'coffee_machine' | 'table' | 'meeting_table'
  | 'server_rack' | 'camera' | 'tv' | 'bookshelf' | 'reception_desk' | 'neon_sign'
  | 'vending' | 'arcade' | 'lamp' | 'rug' | 'whiteboard' | 'editing_station' | 'bed_pod'
  | 'elevator' | 'toilet' | 'sink' | 'fridge' | 'kitchen_counter' | 'water_cooler';

export interface Furniture {
  id: string;
  type: FurnitureType;
  x: number; // posição em tiles (pode ser fracionada em 0.5)
  z: number;
  rot: number; // 0..3 (x 90°)
  color?: string;
}

export interface Layout {
  width: number;
  depth: number;
  rooms: Room[];
  furniture: Furniture[];
}

export interface OfficeStats {
  money: number;
  xp: number;
  level: number;
}

export interface OfficeSettings {
  requireApproval: boolean; // aprovação humana antes de publicar
  autoPipeline: boolean; // redação busca pautas sozinha
  pipelineIntervalMin: number; // intervalo entre pautas automáticas
  socialChat: boolean; // agentes ociosos conversam entre si (consome tokens)
  cityName?: string; // nome no letreiro da cidade ao redor (ausente = Fantom City)
  freeRoam?: boolean; // agentes ociosos circulam pelo escritório (ausente = ligado)
  feeds: string[]; // URLs RSS usadas pelo pesquisador
}

export interface Office {
  id: string;
  brand: Brand;
  layout: Layout;
  stats: OfficeStats;
  settings: OfficeSettings;
  createdAt: number;
}

// ---------- Agentes ----------
export type AgentStatus =
  | 'working' | 'researching' | 'writing' | 'reviewing' | 'publishing' | 'talking'
  | 'meeting' | 'resting' | 'idle' | 'problem' | 'offline';

export const STATUS_LABEL: Record<AgentStatus, string> = {
  working: 'Trabalhando', researching: 'Pesquisando', writing: 'Escrevendo',
  reviewing: 'Revisando', publishing: 'Publicando', talking: 'Conversando',
  meeting: 'Em reunião', resting: 'Descansando', idle: 'Aguardando tarefa',
  problem: 'Com problema', offline: 'Offline',
};

export type Mood = 'happy' | 'focused' | 'neutral' | 'tired' | 'stressed';

/** Responsabilidades na redação. Um agente pode acumular várias. */
export type Duty = 'research' | 'verify' | 'write' | 'edit' | 'media' | 'publish';
export const DUTY_LABEL: Record<Duty, string> = {
  research: 'Pesquisa', verify: 'Verificação', write: 'Redação',
  edit: 'Edição', media: 'Mídia', publish: 'Publicação',
};

/** 'external' = agente que já trabalha em outro sistema e REPORTA a própria atividade via /api/ingest. */
export type ProviderKind = 'anthropic' | 'openai' | 'ollama' | 'webhook' | 'external' | 'demo';

export interface Appearance {
  skin: string;
  hair: 'short' | 'long' | 'bun' | 'bald' | 'spiky' | 'cap';
  hairColor: string;
  top: string;
  bottom: string;
  accessory: 'none' | 'glasses' | 'headphones' | 'badge';
  uniform: boolean; // usa a cor da marca na roupa
  build: 'slim' | 'regular' | 'broad';
}

/** Configuração de conexão. `hasSecret` substitui o segredo ao sair do backend. */
export interface AgentConnection {
  provider: ProviderKind;
  model: string; // ex.: claude-sonnet-5-5, gpt-4o, llama3
  baseUrl: string; // openai-compatível, ollama ou webhook
  hasSecret: boolean;
  secretEnv: string; // nome de variável de ambiente alternativa (opcional)
}

export interface ConnectionHealth {
  ok: boolean;
  checkedAt: number;
  detail: string; // mensagem legível: o que falta ou qual erro ocorreu
}

export interface AgentPermissions {
  canPublish: boolean; // publicar sem aprovação humana
  canChatWithAgents: boolean;
  canUseWeb: boolean; // buscar feeds / fontes
}

export interface Agent {
  id: string;
  officeId: string;
  name: string;
  photo: string | null; // dataURL
  role: string; // cargo
  specialty: string;
  personality: string;
  backstory: string;
  goals: string;
  department: string; // id da sala
  duties: Duty[];
  appearance: Appearance;
  connection: AgentConnection;
  health: ConnectionHealth;
  permissions: AgentPermissions;
  // estado vivo
  status: AgentStatus;
  mood: Mood;
  energy: number; // 0..100
  productivity: number; // 0..100
  taskLabel: string;
  progress: number; // 0..1
  /** Onde o agente deve estar. O cliente cuida do caminho e da animação. */
  location: { kind: 'desk' } | { kind: 'room'; roomId: string };
  relationships: Record<string, number>; // agentId -> afinidade 0..100
  tasksDone: number;
  createdAt: number;
}

/** Corpo para criar/editar agente. `secret` só trafega do cliente para o servidor. */
export interface AgentInput {
  name: string;
  photo?: string | null;
  role: string;
  specialty?: string;
  personality?: string;
  backstory?: string;
  goals?: string;
  department: string;
  duties: Duty[];
  appearance: Appearance;
  connection: { provider: ProviderKind; model: string; baseUrl: string; secretEnv: string; secret?: string };
  permissions: AgentPermissions;
}

export interface Memory {
  id: string;
  agentId: string;
  kind: 'task' | 'chat' | 'meeting' | 'fact';
  content: string;
  ts: number;
}

export interface Activity {
  id: string;
  agentId: string;
  status: AgentStatus;
  label: string;
  ts: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  from: string; // agentId ou 'user'
  fromName: string;
  text: string;
  ts: number;
  simulated: boolean; // true quando veio do adaptador demo
}

export interface Conversation {
  id: string;
  officeId: string;
  kind: 'user' | 'agents' | 'meeting';
  title: string;
  participants: string[]; // agentIds
  active: boolean;
  startedAt: number;
  messages?: ChatMessage[];
}

// ---------- Redação ----------
export type StoryStage =
  | 'research' | 'verify' | 'write' | 'edit' | 'media' | 'prepare'
  | 'approval' | 'scheduled' | 'published' | 'rejected' | 'error';

export const STAGE_LABEL: Record<StoryStage, string> = {
  research: 'Pesquisa', verify: 'Verificação', write: 'Redação', edit: 'Edição',
  media: 'Mídia', prepare: 'Preparação', approval: 'Aguardando aprovação',
  scheduled: 'Agendada', published: 'Publicada', rejected: 'Rejeitada', error: 'Erro',
};

export type Platform = 'internal' | 'site' | 'facebook' | 'instagram';

export interface StoryStep {
  stage: StoryStage;
  agentId: string | null;
  agentName: string;
  output: string;
  ts: number;
  simulated: boolean;
}

export interface Story {
  id: string;
  officeId: string;
  title: string;
  topic: string;
  sourceUrl: string;
  sourceName: string;
  imageUrl: string;
  stage: StoryStage;
  waitingFor: string; // motivo quando parada (ex.: "nenhum agente com função Edição")
  body: string; // texto final
  caption: string; // legenda para redes sociais
  steps: StoryStep[];
  platforms: Platform[];
  results: { platform: Platform; ok: boolean; detail: string; ts: number }[];
  scheduledAt: number | null;
  simulated: boolean; // alguma etapa foi feita em modo demo
  createdAt: number;
  updatedAt: number;
}

export interface PlatformStatus {
  platform: Platform;
  configured: boolean;
  missing: string[]; // variáveis de ambiente que faltam
}

export interface ErrorLog {
  id: string;
  officeId: string;
  scope: string;
  message: string;
  ts: number;
}

// ---------- Segurança ----------
export interface SecurityEvent {
  ts: number;
  kind: 'login_ok' | 'login_failed' | 'login_blocked' | 'ingest_denied' | 'ingest_rate_limited' | 'viewers_revoked' | 'admins_revoked' | 'ingest_rotated';
  detail: string;
}

export interface SecurityReport {
  authRequired: boolean; // false = sem ADMIN_PASSWORD
  secretKeySource: 'env' | 'file'; // de onde vem a chave que cifra as credenciais dos agentes
  startedAt: number; // início do processo: os eventos valem a partir daqui
  viewerLinks: { createdAt: number }[]; // links de visitante ativos deste escritório
  adminSessions: number;
  ingestTokenCreatedAt: number | null;
  events: SecurityEvent[];
  errors: ErrorLog[];
}

export interface Report {
  storiesByStage: Record<string, number>;
  publishedTotal: number;
  agents: { id: string; name: string; tasksDone: number; productivity: number; status: AgentStatus }[];
  errors: ErrorLog[];
}

export interface Notification {
  id: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  text: string;
  ts: number;
}

// ---------- Tempo real ----------
export type ServerEvent =
  | { type: 'hello'; officeId: string; role: Role }
  | { type: 'agent.update'; agent: Agent }
  | { type: 'agent.remove'; agentId: string }
  | { type: 'office.update'; office: Office }
  | { type: 'story.update'; story: Story }
  | { type: 'conversation.update'; conversation: Conversation }
  | { type: 'conversation.message'; message: ChatMessage }
  | { type: 'notification'; notification: Notification };

export interface Session {
  role: Role;
  authRequired: boolean; // false = modo local sem senha
  officeId: string | null; // viewer fica preso a um escritório
}

// ---------- Economia ----------
/** Economia desativada: tudo custa zero. Os campos continuam no contrato para uso futuro. */
export const FURNITURE_PRICE = new Proxy({} as Record<FurnitureType, number>, { get: () => 0 });
export const ROOM_PRICE_PER_TILE = 0;
export const HIRE_COST = 0;
export const STORY_REWARD = 0;
export const XP_PER_TASK = 15;
export const xpForLevel = (level: number) => 100 * level * level;
export const maxAgentsForLevel = (_level: number) => 200;

// ---------- Vínculos entre agentes ----------
export type Bond = 'colleague' | 'friend' | 'close' | 'partner';
export const BOND_LABEL: Record<Bond, string> = { colleague: 'colegas', friend: 'amigos', close: 'grandes amigos', partner: 'namorando' };
export const BOND_ICON: Record<Bond, string> = { colleague: '🤝', friend: '😊', close: '🤗', partner: '💕' };
const affinity = (a: Pick<Agent, 'relationships'>, id: string): number => a.relationships[id] ?? 0;
const favorite = (a: Pick<Agent, 'relationships'>): string | null =>
  Object.entries(a.relationships).sort((x, y) => (y[1] - x[1]) || x[0].localeCompare(y[0]))[0]?.[0] ?? null;

/**
 * Nível do vínculo, derivado só da afinidade acumulada (convivência e conversas reais).
 * Namoro exige afinidade muito alta dos dois lados e que cada um seja o preferido do outro.
 */
export function bondLevel(a: Pick<Agent, 'id' | 'relationships'>, b: Pick<Agent, 'id' | 'relationships'>): Bond {
  const v = Math.min(affinity(a, b.id), affinity(b, a.id));
  if (v >= 90 && favorite(a) === b.id && favorite(b) === a.id) return 'partner';
  return v >= 78 ? 'close' : v >= 62 ? 'friend' : 'colleague';
}

/** Texto curto do que o agente faz agora: a tarefa, ou onde ele está quando saiu da mesa sem tarefa. */
export function activityLabel(a: Pick<Agent, 'status' | 'taskLabel' | 'location' | 'department'>, rooms: Room[]): string {
  if (a.taskLabel) return a.taskLabel;
  if (a.location.kind === 'room' && (a.status === 'idle' || a.status === 'resting')) {
    const roomId = a.location.roomId;
    const r = rooms.find((x) => x.id === roomId);
    if (r) {
      if (r.type === 'cafeteria' || r.type === 'kitchen') return 'Na copa, tomando um café';
      if (r.type === 'restroom') return 'No banheiro';
      if (r.type === 'reception') return 'Na recepção';
      if (r.type === 'elevator') return 'No hall dos elevadores';
      if (r.type === 'lounge') return 'Descansando';
      if (r.id !== a.department) return `Visitando ${r.name}`;
    }
  }
  return STATUS_LABEL[a.status];
}
