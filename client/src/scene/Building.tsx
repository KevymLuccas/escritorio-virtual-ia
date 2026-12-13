import { memo, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { Brand, Furniture, Layout, Room, Side } from '../../../shared/types.ts';
import { CATALOG, footprint, rotOffset } from '../game/catalog.ts';
import { useGame } from '../game/store.ts';
import { Box, GEO, TextPlane, floorTexture, mat, textTexture } from './prims.tsx';

const WALL_H = 2.2;
const SOLID_H = 1.25;
const T = 0.1; // espessura
const INSET = 0.06;

interface Seg { a: number; b: number; kind: 'wall' | 'window' }

function segments(r: Room, side: Side): { segs: Seg[]; doors: [number, number][] } {
  const L = side === 'n' || side === 's' ? r.w : r.d;
  const doors = r.doors.filter((o) => o.side === side).map((o) => [Math.max(0, o.offset), Math.min(L, o.offset + o.width)] as [number, number]);
  const wins = r.windows.filter((o) => o.side === side).map((o) => [Math.max(0, o.offset), Math.min(L, o.offset + o.width)] as [number, number]);
  const cuts = new Set<number>([0, L]);
  [...doors, ...wins].forEach(([a, b]) => { cuts.add(a); cuts.add(b); });
  const pts = [...cuts].sort((a, b) => a - b);
  const segs: Seg[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const mid = (a + b) / 2;
    if (doors.some(([x, y]) => mid > x && mid < y)) continue;
    segs.push({ a, b, kind: wins.some(([x, y]) => mid > x && mid < y) ? 'window' : 'wall' });
  }
  return { segs, doors };
}

const NORMALS: Record<Side, [number, number]> = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };

function WallSide({ r, side, register }: { r: Room; side: Side; register: (g: THREE.Group | null, n: [number, number]) => void }) {
  const { segs, doors } = useMemo(() => segments(r, side), [r, side]);
  const horizontal = side === 'n' || side === 's';
  const pos: [number, number, number] =
    side === 'n' ? [r.x, 0, r.z + INSET] : side === 's' ? [r.x, 0, r.z + r.d - INSET]
      : side === 'w' ? [r.x + INSET, 0, r.z] : [r.x + r.w - INSET, 0, r.z];
  return (
    <group position={pos} rotation={[0, horizontal ? 0 : -Math.PI / 2, 0]} ref={(g) => register(g, NORMALS[side])}>
      {segs.map((s) => {
        const len = s.b - s.a;
        const cx = (s.a + s.b) / 2;
        const solid = s.kind === 'window' ? 0.4 : SOLID_H;
        return (
          <group key={`${s.a}-${s.kind}`}>
            <Box c={r.wallColor} p={[cx, solid / 2, 0]} s={[len, solid, T]} rough={0.85} />
            <Box c={r.lightColor} p={[cx, (solid + WALL_H) / 2, 0]} s={[len, WALL_H - solid, T * 0.4]} opacity={s.kind === 'window' ? 0.22 : 0.12} rough={0.1} />
            <Box c={r.lightColor} p={[cx, WALL_H, 0]} s={[len, 0.05, T]} emissive={1.8} shadow={false} />
          </group>
        );
      })}
      {doors.map(([a, b]) => (
        <group key={`d${a}`}>
          <Box c={r.lightColor} p={[a + 0.04, WALL_H / 2, 0]} s={[0.08, WALL_H, T * 1.3]} emissive={1.4} shadow={false} />
          <Box c={r.lightColor} p={[b - 0.04, WALL_H / 2, 0]} s={[0.08, WALL_H, T * 1.3]} emissive={1.4} shadow={false} />
        </group>
      ))}
    </group>
  );
}

/**
 * Onde escrever o nome da sala no piso: uma faixa livre de móveis e cadeiras, de preferência no meio da sala
 * (perto das paredes da frente o próprio muro esconde o texto).
 */
function labelSpot(r: Room, furniture: Furniture[], textW: number, textH: number): { x: number; z: number; scale: number } {
  const rects: [number, number, number, number][] = [];
  for (const f of furniture) {
    if (f.type === 'rug' || f.x < r.x || f.x > r.x + r.w || f.z < r.z || f.z > r.z + r.d) continue;
    const fp = footprint(f);
    rects.push([fp.x0 - 0.1, fp.z0 - 0.1, fp.x1 + 1.1, fp.z1 + 1.1]);
    for (const s of CATALOG[f.type].seats ?? []) {
      const [ox, oz] = rotOffset(s.x, s.z, f.rot);
      rects.push([f.x + ox - 0.45, f.z + oz - 0.45, f.x + ox + 0.45, f.z + oz + 0.45]);
    }
  }
  const free = (x: number, z: number, w: number) => !rects.some(([x0, z0, x1, z1]) => x + w / 2 > x0 && x - w / 2 < x1 && z + textH / 2 > z0 && z - textH / 2 < z1);
  const cx = r.x + r.w / 2;
  const cz = r.z + r.d / 2;
  for (const scale of [1, 0.8, 0.62]) {
    const w = textW * scale;
    if (w > r.w - 0.8) continue;
    let best: { x: number; z: number; cost: number } | null = null;
    for (let z = r.z + 0.6; z <= r.z + r.d - 0.6; z += 0.25) for (let x = r.x + 0.4 + w / 2; x <= r.x + r.w - 0.4 - w / 2; x += 0.25) {
      if (!free(x, z, w)) continue;
      const cost = Math.abs(z - cz) * 1.4 + Math.abs(x - cx) * 0.5;
      if (!best || cost < best.cost) best = { x, z, cost };
    }
    if (best) return { x: best.x, z: best.z, scale };
  }
  return { x: cx, z: r.z + r.d - 0.62, scale: Math.min(1, (r.w - 0.8) / textW) };
}

const SIDES: Side[] = ['n', 's', 'w', 'e'];

const RoomView = memo(function RoomView({ r, furniture, lights, register, onFloor }: {
  r: Room; furniture: Furniture[]; lights: boolean;
  register: (key: string, g: THREE.Group | null, n: [number, number]) => void;
  onFloor?: (r: Room, e: ThreeEvent<MouseEvent>) => void;
}) {
  const tex = useMemo(() => {
    const t = floorTexture(r.floor).clone();
    t.repeat.set(r.w / 2, r.d / 2);
    t.needsUpdate = true;
    return t;
  }, [r.floor, r.w, r.d]);
  const cx = r.x + r.w / 2;
  const cz = r.z + r.d / 2;
  const label = useMemo(() => {
    const H = 0.42;
    return { H, ...labelSpot(r, furniture, textTexture(r.name.toUpperCase(), r.lightColor, false).aspect * H, H) };
  }, [r, furniture]);
  return (
    <group>
      <mesh geometry={GEO.plane} position={[cx, 0.01, cz]} rotation={[-Math.PI / 2, 0, 0]} scale={[r.w, r.d, 1]} receiveShadow
        onClick={onFloor ? (e) => onFloor(r, e) : undefined}>
        <meshStandardMaterial map={tex} roughness={0.75} metalness={0.05} />
      </mesh>
      {/* contorno neon no piso: identidade da sala sem custo de luz */}
      <Box c={r.lightColor} p={[cx, 0.02, r.z + 0.22]} s={[r.w - 0.5, 0.012, 0.04]} emissive={1.5} shadow={false} />
      <Box c={r.lightColor} p={[cx, 0.02, r.z + r.d - 0.22]} s={[r.w - 0.5, 0.012, 0.04]} emissive={1.5} shadow={false} />
      <TextPlane text={r.name.toUpperCase()} color={r.lightColor} height={label.H * label.scale} glow={false}
        position={[label.x, 0.035, label.z]} rotation={[-Math.PI / 2, 0, 0]} />
      {SIDES.map((side) => (
        <WallSide key={side} r={r} side={side} register={(g, n) => register(`${r.id}-${side}`, g, n)} />
      ))}
      {lights && r.lightIntensity > 0 && (
        <pointLight position={[cx, 2.6, cz]} color={r.lightColor} intensity={r.lightIntensity * 14} distance={Math.max(r.w, r.d) * 1.1} decay={1.6} />
      )}
    </group>
  );
});

function corridorTexture(brand: Brand, w: number, d: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#292a2d';
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = brand.primary;
  g.globalAlpha = 0.3;
  g.strokeRect(0.5, 0.5, 63, 63);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w, d);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function Building({ layout, brand, onFloor, onGround }: {
  layout: Layout; brand: Brand;
  onFloor?: (r: Room, e: ThreeEvent<MouseEvent>) => void;
  onGround?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const quality = useGame((s) => s.quality);
  const wallsMode = useGame((s) => s.walls);
  const city = useGame((s) => s.city);
  const walls = useRef(new Map<string, { g: THREE.Group; n: [number, number] }>());
  const dir = useMemo(() => new THREE.Vector3(), []);
  const register = (key: string, g: THREE.Group | null, n: [number, number]) => {
    if (g) walls.current.set(key, { g, n });
    else walls.current.delete(key);
  };
  useFrame(({ camera }, dt) => {
    camera.getWorldDirection(dir);
    const k = Math.min(1, dt * 8);
    walls.current.forEach(({ g, n }) => {
      const facing = -(n[0] * dir.x + n[1] * dir.z);
      const low = wallsMode === 'down' || (wallsMode === 'cutaway' && facing > 0.25);
      const target = low ? 0.1 : 1;
      if (Math.abs(g.scale.y - target) > 0.002) g.scale.y += (target - g.scale.y) * k;
    });
  });
  const corridor = useMemo(() => corridorTexture(brand, layout.width, layout.depth), [brand.primary, layout.width, layout.depth]);
  const { width: W, depth: D } = layout;
  return (
    <group>
      {/* terreno */}
      {!city && <mesh geometry={GEO.plane} rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, -0.42, D / 2]} scale={[400, 400, 1]} material={mat(brand.background, { rough: 1 })} />}
      {/* laje do prédio */}
      <Box c="#202123" p={[W / 2, -0.2, D / 2]} s={[W + 1.2, 0.4, D + 1.2]} />
      <Box c={brand.primary} p={[W / 2, -0.02, D / 2]} s={[W + 1.24, 0.03, D + 1.24]} emissive={1.6} shadow={false} />
      <mesh geometry={GEO.plane} rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, 0.002, D / 2]} scale={[W, D, 1]} receiveShadow onClick={onGround}>
        <meshStandardMaterial map={corridor} roughness={0.6} metalness={0.2} />
      </mesh>
      {layout.rooms.map((r) => (
        <RoomView key={r.id} r={r} furniture={layout.furniture} lights={quality === 'high'} register={register} onFloor={onFloor} />
      ))}
    </group>
  );
}
