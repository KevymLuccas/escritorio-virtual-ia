// Modo demonstração: deixa o escritório vivo sem nenhuma chave de API.
// - seedDemoAgents: cria agentes fictícios (provedor 'demo') no primeiro escritório, só quando o banco está vazio.
// - startDemoWork: agentes 'demo' ociosos recebem tarefas roteirizadas (a interface sinaliza o modo pelo provider 'demo').
// Desligue com DEMO_AGENTS=0 (não cria os agentes) e DEMO_ACTIVITY=0 (não roteiriza tarefas).
import type { Agent, AgentStatus, Appearance, Duty, RoomType } from '../../../shared/types.ts';
import { agentsRepo, officesRepo } from '../db/repos.ts';
import { uid } from '../db/database.ts';
import { errText } from '../logs.ts';
import { updateOffice } from '../offices.ts';
import { healthOk } from './adapters/base.ts';
import { allAgents, claim, getAgent, isFree, release, rt, setState } from './manager.ts';

const flag = (name: string): boolean => !['0', 'false', 'off', 'nao', 'não'].includes(String(process.env[name] ?? '1').trim().toLowerCase());
export const demoAgentsEnabled = (): boolean => flag('DEMO_AGENTS');
export const demoActivityEnabled = (): boolean => flag('DEMO_ACTIVITY');

interface DemoSpec { name: string; role: string; room: RoomType; duties: Duty[]; personality: string; appearance: Appearance }

/** Equipe fictícia da "Empresa Exemplo". Nenhum nome se refere a pessoas reais. */
const TEAM: DemoSpec[] = [
  { name: 'Ana', role: 'Atendimento', room: 'reception', duties: [], personality: 'Simpática e organizada',
    appearance: { skin: '#c68958', hair: 'long', hairColor: '#2b1d16', top: '#ec4899', bottom: '#1f2937', accessory: 'headphones', uniform: false, build: 'slim' } },
  { name: 'Leo', role: 'Desenvolvedor', room: 'dev', duties: ['write', 'edit'], personality: 'Curioso e direto',
    appearance: { skin: '#e0ac84', hair: 'spiky', hairColor: '#1b1b1f', top: '#0ea5e9', bottom: '#111827', accessory: 'glasses', uniform: false, build: 'regular' } },
  { name: 'Bia', role: 'Financeiro', room: 'design', duties: ['research', 'verify'], personality: 'Detalhista e calma',
    appearance: { skin: '#f1c9a5', hair: 'bun', hairColor: '#b0413e', top: '#10b981', bottom: '#3f3f46', accessory: 'none', uniform: false, build: 'slim' } },
  { name: 'Caio', role: 'DevOps', room: 'servers', duties: ['publish'], personality: 'Prático e bem-humorado',
    appearance: { skin: '#7a4a2a', hair: 'cap', hairColor: '#1b1b1f', top: '#f59e0b', bottom: '#1e3a5f', accessory: 'badge', uniform: false, build: 'broad' } },
  { name: 'Duda', role: 'Pesquisa de IA', room: 'ai', duties: ['media'], personality: 'Criativa e analítica',
    appearance: { skin: '#a5673f', hair: 'short', hairColor: '#5a3825', top: '#14b8a6', bottom: '#111827', accessory: 'glasses', uniform: false, build: 'regular' } },
];

/** Cria a equipe de demonstração no escritório informado. Chamado só quando o banco acabou de ser criado. */
export function seedDemoAgents(officeId: string): number {
  const office = officesRepo.get(officeId);
  if (!office) return 0;
  const roomFor = (t: RoomType): string => office.layout.rooms.find((r) => r.type === t)?.id ?? office.layout.rooms[0]?.id ?? '';
  const now = Date.now();
  TEAM.forEach((s, i) => {
    const a: Agent = {
      id: uid(), officeId, name: s.name, photo: null, role: s.role, specialty: '', personality: s.personality,
      backstory: 'Personagem fictício do modo demonstração.', goals: '', department: roomFor(s.room), duties: s.duties,
      appearance: s.appearance,
      connection: { provider: 'demo', model: '', baseUrl: '', hasSecret: false, secretEnv: '' },
      health: healthOk('Modo demonstração (sem IA real)'),
      permissions: { canPublish: false, canChatWithAgents: true, canUseWeb: true },
      status: 'idle', mood: 'neutral', energy: 70 + i * 6, productivity: 50, taskLabel: '', progress: 0,
      location: { kind: 'desk' }, relationships: {}, tasksDone: 0, createdAt: now + i,
    };
    agentsRepo.save(a);
  });
  // conversa entre agentes demo não gasta tokens (respostas roteirizadas)
  updateOffice(officeId, (o) => { o.settings.socialChat = true; });
  return TEAM.length;
}

// ---------- Tarefas roteirizadas ----------
const TASKS: Partial<Record<RoomType, string[]>> & { default: string[] } = {
  reception: ['Respondendo chamados de clientes', 'Organizando a agenda da semana', 'Triando e-mails de suporte'],
  dev: ['Corrigindo um bug no login', 'Revisando um pull request', 'Escrevendo testes automatizados', 'Refatorando o módulo de pagamentos'],
  design: ['Desenhando a nova tela de cadastro', 'Revisando o protótipo', 'Organizando o guia de estilo'],
  servers: ['Atualizando o servidor de testes', 'Revisando alertas de monitoramento', 'Ajustando o pipeline de deploy'],
  ai: ['Avaliando respostas do modelo', 'Preparando um conjunto de dados', 'Comparando prompts'],
  default: ['Organizando tarefas do dia', 'Revisando documentos'],
};
/** Cargo vence a sala quando houver tarefas específicas para ele. */
const TASKS_BY_ROLE: [RegExp, string[]][] = [
  [/financ/i, ['Conferindo o fluxo de caixa do mês', 'Montando o relatório financeiro', 'Conciliando pagamentos']],
];
const STATUSES: AgentStatus[] = ['working', 'working', 'researching', 'writing', 'reviewing'];
const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const nextAt = new Map<string, number>();

function runTask(a: Agent): void {
  const office = officesRepo.get(a.officeId);
  const type = office?.layout.rooms.find((r) => r.id === a.department)?.type;
  const byRole = TASKS_BY_ROLE.find(([re]) => re.test(a.role))?.[1];
  const task = pick(byRole || (type && TASKS[type]) || TASKS.default);
  const steps = 6 + Math.floor(Math.random() * 6); // 30 a 55 s
  setState(a, { status: pick(STATUSES), taskLabel: task, progress: 0, location: { kind: 'desk' } });
  let step = 0;
  const timer = setInterval(() => {
    const live = getAgent(a.id);
    step++;
    if (!live || live.status === 'problem' || live.status === 'offline') { clearInterval(timer); release(a); return; }
    if (step < steps) { setState(live, { progress: step / steps }); return; }
    clearInterval(timer);
    live.tasksDone++;
    setState(live, { status: 'idle', taskLabel: '', progress: 0 });
    release(live);
    nextAt.set(live.id, Date.now() + 15000 + Math.random() * 45000);
  }, 5000);
  timer.unref();
}

/** Laço leve: de tempos em tempos, um agente 'demo' livre começa uma tarefa roteirizada. */
export function startDemoWork(): void {
  if (!demoActivityEnabled()) return;
  setInterval(() => {
    const now = Date.now();
    for (const a of allAgents()) {
      try {
        if (a.connection.provider !== 'demo' || a.status !== 'idle' || !isFree(a)) continue;
        if (!nextAt.has(a.id)) { nextAt.set(a.id, now + 3000 + Math.random() * 20000); continue; }
        if (now < nextAt.get(a.id)! || rt(a.id).restUntil > now) continue;
        if (claim(a)) runTask(a);
      } catch (e) { console.error('[erro] demo:', errText(e)); }
    }
  }, 3000).unref();
}
