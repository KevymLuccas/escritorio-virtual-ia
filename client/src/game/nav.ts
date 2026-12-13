import type { Agent, Furniture, Layout, Room, Side } from '../../../shared/types.ts';
import { CATALOG, footprint, rotOffset } from './catalog.ts';

export interface Spot { x: number; z: number; face: number; sit: boolean; kind: 'work' | 'rest' | 'meeting' | 'stand' }

export interface NavGrid {
  w: number;
  d: number;
  blocked: Uint8Array; // tile ocupado por móvel
  room: Int16Array; // índice da sala (-1 = corredor)
  layout: Layout;
}

export function roomAt(layout: Layout, x: number, z: number): Room | undefined {
  return layout.rooms.find((r) => x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.d);
}

export function buildGrid(layout: Layout): NavGrid {
  const w = layout.width;
  const d = layout.depth;
  const blocked = new Uint8Array(w * d);
  const room = new Int16Array(w * d).fill(-1);
  layout.rooms.forEach((r, i) => {
    for (let z = r.z; z < r.z + r.d; z++) for (let x = r.x; x < r.x + r.w; x++) {
      if (x >= 0 && z >= 0 && x < w && z < d) room[z * w + x] = i;
    }
  });
  for (const f of layout.furniture) {
    if (!CATALOG[f.type]?.blocks) continue;
    const fp = footprint(f);
    for (let z = fp.z0; z <= fp.z1; z++) for (let x = fp.x0; x <= fp.x1; x++) {
      if (x >= 0 && z >= 0 && x < w && z < d) blocked[z * w + x] = 1;
    }
  }
  return { w, d, blocked, room, layout };
}

function hasDoor(r: Room, side: Side, along: number): boolean {
  return r.doors.some((o) => o.side === side && along >= o.offset && along < o.offset + o.width);
}

/** Pode atravessar do tile (ax,az) para o vizinho (bx,bz)? Paredes só abrem nas portas. */
function canCross(g: NavGrid, ax: number, az: number, bx: number, bz: number): boolean {
  const ra = g.room[az * g.w + ax];
  const rb = g.room[bz * g.w + bx];
  if (ra === rb) return true;
  const check = (ri: number, fromX: number, fromZ: number, toX: number, toZ: number) => {
    if (ri < 0) return true;
    const r = g.layout.rooms[ri];
    let side: Side;
    let along: number;
    if (toX > fromX) { side = 'e'; along = fromZ - r.z; }
    else if (toX < fromX) { side = 'w'; along = fromZ - r.z; }
    else if (toZ > fromZ) { side = 's'; along = fromX - r.x; }
    else { side = 'n'; along = fromX - r.x; }
    return hasDoor(r, side, along);
  };
  return check(ra, ax, az, bx, bz) && check(rb, bx, bz, ax, az);
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** A* em grade de 4 direções. Retorna centros dos tiles (sem o inicial). */
export function findPath(g: NavGrid, sx: number, sz: number, tx: number, tz: number): { x: number; z: number }[] | null {
  const clamp = (v: number, m: number) => Math.max(0, Math.min(m - 1, Math.floor(v)));
  const s = clamp(sz, g.d) * g.w + clamp(sx, g.w);
  const t = clamp(tz, g.d) * g.w + clamp(tx, g.w);
  if (s === t) return [];
  const n = g.w * g.d;
  const cost = new Float32Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const open: number[] = [s];
  const fScore = new Float32Array(n).fill(Infinity);
  const h = (i: number) => Math.abs((i % g.w) - (t % g.w)) + Math.abs(Math.floor(i / g.w) - Math.floor(t / g.w));
  cost[s] = 0;
  fScore[s] = h(s);
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (fScore[open[i]] < fScore[open[bi]]) bi = i;
    const cur = open.splice(bi, 1)[0];
    if (cur === t) break;
    const cx = cur % g.w;
    const cz = Math.floor(cur / g.w);
    for (const [dx, dz] of DIRS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= g.w || nz >= g.d) continue;
      const ni = nz * g.w + nx;
      if (g.blocked[ni] && ni !== t) continue;
      if (!canCross(g, cx, cz, nx, nz)) continue;
      const c = cost[cur] + 1;
      if (c < cost[ni]) {
        cost[ni] = c;
        from[ni] = cur;
        fScore[ni] = c + h(ni);
        if (!open.includes(ni)) open.push(ni);
      }
    }
  }
  if (from[t] === -1) return null;
  const path: { x: number; z: number }[] = [];
  for (let i = t; i !== s && i !== -1; i = from[i]) path.push({ x: (i % g.w) + 0.5, z: Math.floor(i / g.w) + 0.5 });
  return path.reverse();
}

function seatsOf(f: Furniture): Spot[] {
  const def = CATALOG[f.type];
  return (def.seats ?? []).map((s) => {
    const [ox, oz] = rotOffset(s.x, s.z, f.rot);
    let face: number;
    if (s.kind === 'rest') face = f.rot * (Math.PI / 2); // olha para a frente do móvel
    else face = Math.atan2(-ox, -oz); // olha para o centro do móvel
    return { x: f.x + ox, z: f.z + oz, face, sit: true, kind: s.kind };
  });
}

function furnitureIn(layout: Layout, r: Room): Furniture[] {
  return layout.furniture
    .filter((f) => f.x >= r.x && f.x <= r.x + r.w && f.z >= r.z && f.z <= r.z + r.d)
    .sort((a, b) => (a.z - b.z) || (a.x - b.x) || a.id.localeCompare(b.id));
}

function freeTiles(g: NavGrid, r: Room): Spot[] {
  const out: Spot[] = [];
  for (let z = r.z + 1; z < r.z + r.d - 1; z += 2) for (let x = r.x + 1; x < r.x + r.w - 1; x += 2) {
    if (x < g.w && z < g.d && !g.blocked[z * g.w + x]) out.push({ x: x + 0.5, z: z + 0.5, face: 0, sit: false, kind: 'stand' });
  }
  return out;
}

/**
 * Calcula onde cada agente deve estar, de forma determinística
 * (mesmas entradas → mesmos lugares em todos os navegadores).
 */
export function assignSpots(g: NavGrid, agents: Agent[]): Record<string, Spot> {
  const layout = g.layout;
  const result: Record<string, Spot> = {};
  const sorted = [...agents].sort((a, b) => (a.createdAt - b.createdAt) || a.id.localeCompare(b.id));
  const taken = new Set<string>();
  const key = (s: Spot) => `${s.x.toFixed(2)},${s.z.toFixed(2)}`;
  const take = (cands: Spot[]): Spot | undefined => {
    const s = cands.find((c) => !taken.has(key(c)));
    if (s) taken.add(key(s));
    return s;
  };
  const fallback = (r: Room | undefined): Spot => {
    const room = r ?? layout.rooms[0];
    if (!room) return { x: 1.5, z: 1.5, face: 0, sit: false, kind: 'stand' };
    return take(freeTiles(g, room)) ?? { x: room.x + room.w / 2, z: room.z + room.d / 2, face: 0, sit: false, kind: 'stand' };
  };

  // 1) mesas fixas por departamento
  const desk: Record<string, Spot> = {};
  for (const a of sorted) {
    const r = layout.rooms.find((x) => x.id === a.department);
    const work = r ? furnitureIn(layout, r).flatMap(seatsOf).filter((s) => s.kind === 'work') : [];
    desk[a.id] = take(work) ?? fallback(r);
  }
  // 2) posição atual
  for (const a of sorted) {
    if (a.location.kind === 'desk') { result[a.id] = desk[a.id]; continue; }
    const roomId = a.location.roomId;
    const r = layout.rooms.find((x) => x.id === roomId);
    if (!r) { result[a.id] = desk[a.id]; continue; }
    const want = a.status === 'meeting' ? 'meeting' : 'rest';
    const seats = furnitureIn(layout, r).flatMap(seatsOf).filter((s) => s.kind === want);
    result[a.id] = take(seats) ?? fallback(r);
  }
  return result;
}
