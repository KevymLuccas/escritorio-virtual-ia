// Vida social do escritório: agentes ociosos circulam (copa, recepção, visitar colegas) e os vínculos
// crescem com convivência e conversas reais. Nada aqui muda o status nem inventa tarefa ou fala:
// só o lugar onde o agente ocioso está e a afinidade entre quem de fato conviveu.
import type { Agent, Office, RoomType } from '../../../shared/types.ts';
import { bondLevel, BOND_LABEL } from '../../../shared/types.ts';
import { notify } from '../realtime/hub.ts';
import { getAgent, listAgents, touch } from './manager.ts';

const LEISURE: RoomType[] = ['cafeteria', 'kitchen', 'lounge', 'reception'];
const STAY_MS: [number, number] = [20_000, 45_000];
const GAP_MS: [number, number] = [50_000, 160_000];
const TOGETHER_EVERY_MS = 20_000;
const TOGETHER_GAIN = 1.5;

const between = ([a, b]: [number, number]): number => a + Math.random() * (b - a);
const state = new Map<string, { until: number; nextAt: number }>();
const lastTogether = new Map<string, number>();

const st = (id: string, now: number) => {
  let s = state.get(id);
  if (!s) { s = { until: 0, nextAt: now + between(GAP_MS) * 0.5 }; state.set(id, s); }
  return s;
};

function pickRoom(office: Office, a: Agent): string | null {
  const rooms = office.layout.rooms;
  const ofType = (types: RoomType[]) => rooms.filter((r) => types.includes(r.type));
  const k = Math.random();
  // visitar o colega de quem mais gosta
  if (k < 0.25) {
    const best = Object.entries(a.relationships).sort((x, y) => y[1] - x[1])[0];
    const friend = best ? getAgent(best[0]) : null;
    if (friend && friend.department !== a.department && rooms.some((r) => r.id === friend.department)) return friend.department;
  }
  const pool = k < 0.7 ? ofType(['cafeteria', 'kitchen', 'lounge']) : k < 0.85 ? ofType(['reception']) : ofType(['restroom']);
  const list = pool.length ? pool : ofType(LEISURE);
  return list.length ? list[Math.floor(Math.random() * list.length)].id : null;
}

/** O próprio agente informou onde está: o passeio automático não o tira de lá por esse tempo. */
export function holdPlace(agentId: string, ms: number): void {
  const now = Date.now();
  const s = st(agentId, now);
  s.until = now + ms;
  s.nextAt = s.until + between(GAP_MS);
}

/** Chamado a cada ciclo para um agente ocioso e livre. */
export function roamTick(office: Office, a: Agent, now: number): void {
  if (office.settings.freeRoam === false) {
    if (a.location.kind === 'room') { a.location = { kind: 'desk' }; touch(a); }
    return;
  }
  const s = st(a.id, now);
  if (a.location.kind === 'room') {
    if (now >= s.until) { a.location = { kind: 'desk' }; s.nextAt = now + between(GAP_MS); touch(a); }
    return;
  }
  if (now < s.nextAt) return;
  const roomId = pickRoom(office, a);
  s.nextAt = now + between(GAP_MS);
  if (!roomId) return;
  s.until = now + between(STAY_MS);
  a.location = { kind: 'room', roomId };
  touch(a);
}

/** Soma afinidade entre dois agentes e avisa quando o vínculo muda de nível. */
export function addAffinity(a: Agent, b: Agent, gain: number): void {
  const before = bondLevel(a, b);
  a.relationships[b.id] = Math.min(100, (a.relationships[b.id] ?? 50) + gain);
  b.relationships[a.id] = Math.min(100, (b.relationships[a.id] ?? 50) + gain);
  const after = bondLevel(a, b);
  touch(a, true);
  touch(b, true);
  if (after !== before && after !== 'colleague') {
    notify(a.officeId, 'info', after === 'partner' ? `💕 ${a.name} e ${b.name} estão namorando.` : `${a.name} e ${b.name} agora são ${BOND_LABEL[after]}.`);
  }
}

/** Quem está ocioso na mesma área de convivência ao mesmo tempo se aproxima. */
export function socialTick(office: Office, now: number): void {
  const leisure = new Set(office.layout.rooms.filter((r) => LEISURE.includes(r.type)).map((r) => r.id));
  const byRoom = new Map<string, Agent[]>();
  for (const a of listAgents(office.id)) {
    if (a.location.kind !== 'room' || !leisure.has(a.location.roomId)) continue;
    if (a.status !== 'idle' && a.status !== 'resting') continue;
    const list = byRoom.get(a.location.roomId) ?? [];
    list.push(a);
    byRoom.set(a.location.roomId, list);
  }
  for (const list of byRoom.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const key = [list[i].id, list[j].id].sort().join('|');
    if (now - (lastTogether.get(key) ?? 0) < TOGETHER_EVERY_MS) continue;
    lastTogether.set(key, now);
    addAffinity(list[i], list[j], TOGETHER_GAIN);
  }
}
