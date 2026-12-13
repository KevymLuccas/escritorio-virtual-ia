// Vida de rua: pedestres nas calçadas, comércio no térreo, helipontos e estacionamento.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Brand } from '../../../shared/types.ts';
import { Box, Cyl, GEO, TextPlane } from './prims.tsx';
import {
  BASE_BOX, CAR_TYPES, FRAG_FLAT, GROUND_Y, PAINT, PARK, PARKING, PARTS, ROAD, carColors, carParts, rng, shader,
  type Block, type CarKind, type Metrics, type Shared,
} from './City.tsx';

// ---------- Pedestres ----------
const CLOTHES = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#64748b', '#f97316', '#e5e7eb', '#0ea5e9', '#f472b6', '#334155'];
const SKIN = ['#f1c9a5', '#e0ac84', '#c68958', '#a5673f', '#7a4a2a'];
const HAIR = ['#111827', '#3f2a1d', '#6b4423', '#a16207', '#d4d4d8', '#7c2d12'];
const PANTS = ['#1f2937', '#111827', '#1e3a5f', '#3f3f46', '#57534e'];
const PED_PARTS = 8; // 2 pernas, tronco, 2 braços, cabeça, cabelo, mochila/bolsa

/**
 * Cada pessoa dá a volta num quarteirão pela calçada, sem nunca pisar na rua:
 * assim nenhum carro passa por cima de ninguém. Braços e pernas balançam no passo.
 */
export function Pedestrians({ m, shared, count }: { m: Metrics; shared: Shared; count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => shader(shared, FRAG_FLAT), [shared]);
  const people = useMemo(() => {
    const rnd = rng(4242);
    const pick = <T,>(l: T[]): T => l[Math.floor(rnd() * l.length)];
    return Array.from({ length: count }, () => {
      // mais gente perto do nosso prédio, onde dá para ver
      const near = rnd() < 0.6;
      const i = Math.round((rnd() - 0.5) * (near ? 2 : 4));
      const j = Math.round((rnd() - 0.5) * (near ? 2 : 4));
      const off = 0.4 + rnd() * 0.85; // posição dentro da calçada (1,6 de largura)
      const hx = m.bx / 2 - ROAD / 2 - off;
      const hz = m.bz / 2 - ROAD / 2 - off;
      return {
        cx: m.cx + i * m.bx, cz: m.cz + j * m.bz, hx, hz, per: 4 * (hx + hz),
        dir: rnd() < 0.5 ? 1 : -1, speed: 1.15 + rnd() * 0.75, phase: rnd() * 1000, tall: 0.9 + rnd() * 0.22,
        top: pick(CLOTHES), legs: pick(PANTS), skin: pick(SKIN), hair: pick(HAIR), bag: rnd() < 0.35 ? pick(CLOTHES) : '',
      };
    });
  }, [count, m.bx, m.bz, m.cx, m.cz]);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const c = new THREE.Color();
    people.forEach((p, i) => {
      const b = i * PED_PARTS;
      mesh.setColorAt(b, c.set(p.legs));
      mesh.setColorAt(b + 1, c.set(p.legs));
      mesh.setColorAt(b + 2, c.set(p.top));
      mesh.setColorAt(b + 3, c.set(p.top).multiplyScalar(0.85));
      mesh.setColorAt(b + 4, c.set(p.top).multiplyScalar(0.85));
      mesh.setColorAt(b + 5, c.set(p.skin));
      mesh.setColorAt(b + 6, c.set(p.hair));
      mesh.setColorAt(b + 7, c.set(p.bag || p.top));
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [people]);

  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    people.forEach((p, i) => {
      // posição ao longo do retângulo da calçada
      let s = (((t * p.speed + p.phase) % p.per) + p.per) % p.per;
      if (p.dir < 0) s = p.per - s;
      let x: number; let z: number; let alongX: boolean; let sign: number;
      const a = 2 * p.hx; const b = 2 * p.hz;
      if (s < a) { x = -p.hx + s; z = -p.hz; alongX = true; sign = 1; }
      else if (s < a + b) { x = p.hx; z = -p.hz + (s - a); alongX = false; sign = 1; }
      else if (s < 2 * a + b) { x = p.hx - (s - a - b); z = p.hz; alongX = true; sign = -1; }
      else { x = -p.hx; z = p.hz - (s - 2 * a - b); alongX = false; sign = -1; }
      sign *= p.dir;
      x += p.cx; z += p.cz;
      const step = t * p.speed * 3.4 + p.phase;
      const swing = Math.sin(step) * 0.62;
      const y0 = GROUND_Y + 0.04 + Math.abs(Math.cos(step)) * 0.035;
      const k = p.tall;
      // membro que gira em torno do quadril/ombro: a caixa nasce na ponta e sobe até a articulação
      const limb = (idx: number, lat: number, jointY: number, len: number, w: number, d: number, ang: number) => {
        const th = ang * sign;
        const fwd = Math.sin(th) * len * k;
        const jy = y0 + jointY * k - Math.cos(th) * len * k;
        if (alongX) { o.position.set(x + fwd, jy, z + lat); o.rotation.set(0, 0, th); o.scale.set(d, len * k, w); }
        else { o.position.set(x + lat, jy, z + fwd); o.rotation.set(-th, 0, 0); o.scale.set(w, len * k, d); }
        o.updateMatrix();
        mesh.setMatrixAt(i * PED_PARTS + idx, o.matrix);
      };
      const block = (idx: number, fwd: number, y: number, w: number, h: number, d: number) => {
        o.rotation.set(0, 0, 0);
        if (alongX) { o.position.set(x + fwd * sign, y0 + y * k, z); o.scale.set(d, h * k, w); }
        else { o.position.set(x, y0 + y * k, z + fwd * sign); o.scale.set(w, h * k, d); }
        o.updateMatrix();
        mesh.setMatrixAt(i * PED_PARTS + idx, o.matrix);
      };
      limb(0, -0.1, 0.82, 0.82, 0.17, 0.2, swing);
      limb(1, 0.1, 0.82, 0.82, 0.17, 0.2, -swing);
      block(2, 0, 0.8, 0.42, 0.62, 0.25);
      limb(3, -0.27, 1.4, 0.6, 0.12, 0.14, -swing * 0.9);
      limb(4, 0.27, 1.4, 0.6, 0.12, 0.14, swing * 0.9);
      block(5, 0, 1.45, 0.25, 0.27, 0.25);
      block(6, -0.02, 1.68, 0.28, 0.1, 0.28);
      if (p.bag) block(7, -0.2, 0.92, 0.32, 0.4, 0.14); else block(7, 0, 0.9, 0.01, 0.01, 0.01);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh key={count} ref={ref} args={[BASE_BOX, material, count * PED_PARTS]} frustumCulled={false} />;
}

// ---------- Estacionamento ----------
interface Piece { x: number; y: number; z: number; sx: number; sy: number; sz: number; c: THREE.Color }

export function Parking({ m, shared }: { m: Metrics; shared: Shared }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => shader(shared, FRAG_FLAT), [shared]);
  const px = m.cx + PARKING[0] * m.bx;
  const pz = m.cz + PARKING[1] * m.bz;
  const lotX = m.bx - ROAD - 3.2;
  const lotZ = m.bz - ROAD - 3.2;
  const pieces = useMemo(() => {
    const rnd = rng(909);
    const out: Piece[] = [];
    const add = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: THREE.Color | string) =>
      out.push({ x: px + x, y, z: pz + z, sx, sy, sz, c: typeof c === 'string' ? new THREE.Color(c) : c.clone() });
    add(0, 0, 0, lotX, 0.06, lotZ, '#161c2a'); // piso
    const slot = 2.7;
    const n = Math.floor((lotX - 5) / slot);
    const rows = lotZ > 17 ? [-lotZ / 2 + 2.6, -1.2, lotZ / 2 - 2.6] : [-lotZ / 2 + 2.6, lotZ / 2 - 2.6];
    rows.forEach((rz, ri) => {
      for (let s = 0; s <= n; s++) add(-lotX / 2 + 2.5 + s * slot, 0.06, rz, 0.1, 0.02, 4.8, '#cbd5e1'); // vagas
      for (let s = 0; s < n; s++) {
        if (rnd() < 0.3) continue; // vaga livre
        const k = rnd();
        const kind: CarKind = k < 0.6 ? 'sedan' : k < 0.9 ? 'suv' : 'van';
        const color = PAINT[Math.floor(rnd() * PAINT.length)];
        const dir = (ri + s) % 2 ? 1 : -1;
        const x = -lotX / 2 + 2.5 + (s + 0.5) * slot;
        const cols: THREE.Color[] = [];
        carColors(color, kind, false, (i, c) => { cols[i] = c.clone(); });
        carParts(CAR_TYPES[kind], kind, (i, off, y, len, h, wid) => add(x, 0.06 + y, rz + off * dir, wid, h, len, cols[i]));
      }
    });
    // guarita e cancela
    add(lotX / 2 - 1.6, 0.06, lotZ / 2 - 1.4, 2, 2.3, 1.8, '#2a2c31');
    add(lotX / 2 - 1.6, 2.36, lotZ / 2 - 1.4, 2.3, 0.14, 2.1, new THREE.Color(2.4, 1.6, 0.5));
    add(lotX / 2 - 1.6, 1.2, lotZ / 2 - 0.48, 1.2, 0.8, 0.04, new THREE.Color(2.2, 1.9, 1.2));
    add(lotX / 2 - 4.4, 1.0, lotZ / 2 - 0.5, 3.4, 0.12, 0.12, new THREE.Color(2.6, 0.5, 0.3));
    return out;
  }, [px, pz, lotX, lotZ]);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    pieces.forEach((p, i) => {
      o.position.set(p.x, GROUND_Y + p.y, p.z);
      o.scale.set(p.sx, p.sy, p.sz);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, p.c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [pieces]);

  return (
    <group>
      <instancedMesh key={pieces.length} ref={ref} args={[BASE_BOX, material, pieces.length]} frustumCulled={false} />
      {/* totem do estacionamento */}
      <Box c="#1e293b" p={[px + lotX / 2 - 0.6, GROUND_Y + 3, pz + lotZ / 2 + 0.2]} s={[0.25, 6, 0.25]} shadow={false} />
      <Box c="#1d4ed8" p={[px + lotX / 2 - 0.6, GROUND_Y + 6.6, pz + lotZ / 2 + 0.2]} s={[2.6, 2.6, 0.3]} emissive={0.9} shadow={false} />
      <TextPlane text="P" color="#ffffff" height={2.3} position={[px + lotX / 2 - 0.6, GROUND_Y + 6.6, pz + lotZ / 2 + 0.37]} />
      <TextPlane text="P" color="#ffffff" height={2.3} position={[px + lotX / 2 - 0.44, GROUND_Y + 6.6, pz + lotZ / 2 + 0.2]} rotation={[0, Math.PI / 2, 0]} />
    </group>
  );
}

// ---------- Comércio e helipontos ----------
const SHOPS: { name: string; color: string }[] = [
  { name: 'RESTAURANTE', color: '#f97316' }, { name: 'CAFÉ', color: '#fbbf24' }, { name: 'PADARIA', color: '#fde68a' },
  { name: 'MERCADO', color: '#22c55e' }, { name: 'FARMÁCIA', color: '#ef4444' }, { name: 'PIZZARIA', color: '#fb7185' },
  { name: 'BAR', color: '#f59e0b' }, { name: 'LANCHONETE', color: '#f59e0b' }, { name: 'LIVRARIA', color: '#38bdf8' },
  { name: 'ACADEMIA', color: '#34d399' }, { name: 'HAMBURGUERIA', color: '#f97316' }, { name: 'SORVETERIA', color: '#f9a8d4' },
  { name: 'BARBEARIA', color: '#93c5fd' }, { name: 'PET SHOP', color: '#4ade80' },
];

function Shop({ x, z, w, face, shop }: { x: number; z: number; w: number; face: 'x' | 'z'; shop: { name: string; color: string } }) {
  // loja na face +x ou +z do prédio: vitrine acesa, toldo e letreiro
  const width = Math.min(w * 0.86, 7.5);
  const signH = Math.min(0.85, (width / Math.max(4, shop.name.length)) * 1.5);
  return (
    <group position={[x, GROUND_Y, z]} rotation={[0, face === 'x' ? Math.PI / 2 : 0, 0]}>
      <Box c="#fde9c4" p={[0, 1.35, 0.03]} s={[width, 2.1, 0.05]} emissive={0.85} shadow={false} />
      <Box c="#0b1020" p={[0, 1.35, 0.06]} s={[0.12, 2.1, 0.03]} shadow={false} />
      <Box c="#0b1020" p={[-width / 4, 1.35, 0.06]} s={[0.06, 2.1, 0.03]} shadow={false} />
      <Box c="#3b2416" p={[width / 4, 1.05, 0.065]} s={[1.0, 2.0, 0.03]} shadow={false} />
      <Box c={shop.color} p={[0, 2.75, 0.6]} s={[width + 0.3, 0.1, 1.25]} r={[0.22, 0, 0]} shadow={false} />
      <Box c="#0b1020" p={[0, 3.45, 0.07]} s={[width, 0.95, 0.08]} shadow={false} />
      <TextPlane text={shop.name} color={shop.color} height={signH} position={[0, 3.45, 0.13]} />
    </group>
  );
}

export interface Pad { key: string; bx: number; bz: number; x: number; z: number; y: number; r: number }

/** Helipontos: no volume mais alto de até 7 torres próximas. bx/bz identificam o prédio. */
export function findPads(m: Metrics, list: Block[]): Pad[] {
  const pads: Pad[] = [];
  list.forEach((b, i) => {
    if (!b.base || !b.tower || pads.length >= 7 || Math.hypot(b.x - m.cx, b.z - m.cz) > m.r0 * 1.15) return;
    const next = list[i + 1];
    const top = next && !next.base && next.x === b.x && next.z === b.z ? next : null; // recuo no topo
    const sx = top ? top.sx : b.sx;
    const sz = top ? top.sz : b.sz;
    const r = Math.min(5, Math.min(sx, sz) * 0.36);
    if (r < 2.4) return;
    pads.push({ key: `h${i}`, bx: b.x, bz: b.z, x: b.x, z: b.z, y: b.h + (top ? top.h : 0), r });
  });
  return pads;
}

/** Lojas no térreo dos prédios mais próximos e helipontos no topo das torres vizinhas. */
export function StreetLife({ m, list }: { m: Metrics; list: Block[]; brand: Brand }) {
  const { shops, pads } = useMemo(() => {
    const shops: { key: string; x: number; z: number; w: number; face: 'x' | 'z'; shop: (typeof SHOPS)[number] }[] = [];
    const pads = findPads(m, list);
    let n = 0;
    list.forEach((b, i) => {
      const dist = Math.hypot(b.x - m.cx, b.z - m.cz);
      if (b.base && dist < m.r0 * 1.05) {
        if (b.shopZ && b.sx > 4) shops.push({ key: `z${i}`, x: b.x, z: b.z + b.sz / 2, w: b.sx, face: 'z', shop: SHOPS[n++ % SHOPS.length] });
        if (b.shopX && b.sz > 4) shops.push({ key: `x${i}`, x: b.x + b.sx / 2, z: b.z, w: b.sz, face: 'x', shop: SHOPS[n++ % SHOPS.length] });
      }
    });
    return { shops: shops.slice(0, 34), pads };
  }, [list, m.cx, m.cz, m.r0]);

  return (
    <group>
      {shops.map((s) => <Shop key={s.key} x={s.x} z={s.z} w={s.w} face={s.face} shop={s.shop} />)}
      {pads.map((p) => (
        <group key={p.key} position={[p.x, GROUND_Y + p.y, p.z]}>
          {/* rede de proteção em volta, abaixo do piso */}
          <Cyl c="#64748b" p={[0, 0.5, 0]} s={[p.r * 2.5, 0.05, p.r * 2.5]} opacity={0.45} shadow={false} />
          <Cyl c="#94a3b8" p={[0, 0.5, 0]} s={[p.r * 2.52, 0.09, p.r * 2.52]} opacity={0.25} shadow={false} />
          {/* plataforma elevada sobre pilares */}
          {[0.6, 2.2, 3.8, 5.4].map((a) => (
            <Cyl key={a} c="#475569" p={[Math.cos(a) * p.r * 0.7, 0.3, Math.sin(a) * p.r * 0.7]} s={[0.3, 0.6, 0.3]} shadow={false} />
          ))}
          <Cyl c="#334155" p={[0, 0.66, 0]} s={[p.r * 2.16, 0.14, p.r * 2.16]} shadow={false} />
          <Cyl c="#1e293b" p={[0, 0.76, 0]} s={[p.r * 2.1, 0.08, p.r * 2.1]} shadow={false} />
          {/* pintura: borda branca, círculo amarelo de toque, H e seta de aproximação */}
          <Cyl c="#e5e7eb" p={[0, 0.805, 0]} s={[p.r * 2.06, 0.012, p.r * 2.06]} shadow={false} />
          <Cyl c="#1e293b" p={[0, 0.81, 0]} s={[p.r * 1.9, 0.012, p.r * 1.9]} shadow={false} />
          <Cyl c="#facc15" p={[0, 0.815, 0]} s={[p.r * 1.5, 0.012, p.r * 1.5]} emissive={0.6} shadow={false} />
          <Cyl c="#1e293b" p={[0, 0.82, 0]} s={[p.r * 1.36, 0.012, p.r * 1.36]} shadow={false} />
          <TextPlane text="H" color="#ffffff" height={p.r * 1.05} glow={false} position={[0, 0.835, 0]} rotation={[-Math.PI / 2, 0, 0]} />
          <Box c="#e5e7eb" p={[0, 0.826, p.r * 0.84]} s={[0.5, 0.01, 0.32]} shadow={false} />
          {/* luzes de perímetro: verdes na borda, vermelhas de obstáculo */}
          {Array.from({ length: 12 }, (_, k) => (k * Math.PI) / 6).map((a, k) => (
            <Box key={a} c={k % 3 === 0 ? '#ef4444' : '#22c55e'} p={[Math.cos(a) * p.r * 1.03, 0.86, Math.sin(a) * p.r * 1.03]} s={[0.16, 0.1, 0.16]} emissive={2.6} shadow={false} />
          ))}
          {/* passarela e escada de acesso, com corrimão */}
          <Box c="#475569" p={[-p.r * 1.3, 0.7, 0]} s={[p.r * 0.7, 0.1, 1.1]} shadow={false} />
          <Box c="#94a3b8" p={[-p.r * 1.3, 1.15, 0.52]} s={[p.r * 0.7, 0.05, 0.05]} shadow={false} />
          <Box c="#94a3b8" p={[-p.r * 1.3, 1.15, -0.52]} s={[p.r * 0.7, 0.05, 0.05]} shadow={false} />
          {[0, 1, 2].map((k) => (
            <Box key={k} c="#475569" p={[-p.r * 1.65 - 0.2 - k * 0.3, 0.54 - k * 0.2, 0]} s={[0.3, 0.1, 1.1]} shadow={false} />
          ))}
          {/* biruta */}
          <Cyl c="#cbd5e1" p={[p.r * 0.95, 1.5, -p.r * 0.95]} s={[0.07, 3, 0.07]} shadow={false} />
          <Box c="#f97316" p={[p.r * 0.95 + 0.5, 2.85, -p.r * 0.95]} s={[0.9, 0.26, 0.26]} emissive={0.7} shadow={false} />
          <Box c="#ffffff" p={[p.r * 0.95 + 0.5, 2.85, -p.r * 0.95]} s={[0.2, 0.27, 0.27]} shadow={false} />
        </group>
      ))}
    </group>
  );
}

// ---------- Topo dos prédios ----------
const CYL = (() => { const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 12); g.translate(0, 0.5, 0); return g; })();
const BRIGHT = { red: new THREE.Color(3.2, 0.3, 0.25), amber: new THREE.Color(2.6, 1.7, 0.5), cyan: new THREE.Color(0.5, 2.2, 2.8) };

/**
 * Cobertura dos prédios vizinhos: mureta, casa de máquinas, ar-condicionado, caixas d'água, antenas,
 * placas solares, dutos e luzes de obstáculo. Também o letreiro com o nome da cidade.
 */
export function Rooftops({ m, list, shared, cityName }: { m: Metrics; list: Block[]; shared: Shared; cityName: string }) {
  const boxRef = useRef<THREE.InstancedMesh>(null);
  const cylRef = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => shader(shared, FRAG_FLAT), [shared]);
  const { boxes, cyls, sign } = useMemo(() => {
    const rnd = rng(31337);
    const boxes: Piece[] = [];
    const cyls: Piece[] = [];
    const col = (c: string | THREE.Color) => (typeof c === 'string' ? new THREE.Color(c) : c);
    let sign: { x: number; y: number; z: number; w: number } | null = null;
    const padAt = new Map(findPads(m, list).map((p) => [`${p.bx}|${p.bz}`, p]));
    let signScore = 0;
    /** Cor de destaque: preto sobre branco e creme, branco sobre preto, e alternando nos cinzas. */
    const contrast = (hex: string, i: number): THREE.Color => {
      const c = new THREE.Color(hex);
      const l = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; // em espaço linear
      const cream = c.r - c.b > 0.04;
      if (l > 0.35) return new THREE.Color(cream ? '#16130f' : '#0c0d0e');
      if (l < 0.03) return new THREE.Color(i % 2 ? '#f2efe8' : '#e3d9c3');
      return new THREE.Color(i % 2 ? '#0c0d0e' : '#f2efe8');
    };
    list.forEach((b, i) => {
      // detalhes na cor oposta: cantos, cornija no topo, friso sobre o térreo e faixas verticais
      if (b.sx >= 1.5 && b.h >= 3 && Math.hypot(b.x - m.cx, b.z - m.cz) < m.r1 * 0.85) {
        const k = contrast(b.c, i);
        const hx0 = b.sx / 2; const hz0 = b.sz / 2;
        const raw = (x: number, y: number, z: number, sx: number, sy: number, sz: number) => boxes.push({ x: b.x + x, y: b.y + y, z: b.z + z, sx, sy, sz, c: k });
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) raw(sx * hx0, 0, sz * hz0, 0.44, b.h, 0.44); // cantos
        const band = (y: number, hgt: number, out: number) => {
          raw(0, y, hz0 + out / 2, b.sx + out * 2, hgt, out); raw(0, y, -hz0 - out / 2, b.sx + out * 2, hgt, out);
          raw(hx0 + out / 2, y, 0, out, hgt, b.sz); raw(-hx0 - out / 2, y, 0, out, hgt, b.sz);
        };
        band(b.h - 0.55, 0.55, 0.2); // cornija
        if (b.base) band(3.05, 0.3, 0.14); // friso sobre o térreo
        if (b.h > 16) band(Math.round((b.h * 0.55) / 3.2) * 3.2 - 0.14, 0.28, 0.12); // cinta no meio das torres
        if (i % 3 === 0 && b.sx > 7) { raw(0, 3.2, hz0 + 0.06, 0.5, b.h - 3.2, 0.12); raw(hx0 + 0.06, 3.2, 0, 0.12, b.h - 3.2, 0.5); } // faixa vertical central
      }
      // fachada: sacadas com guarda-corpo e ar-condicionado de janela nas faces viradas para a câmera
      const near = Math.hypot(b.x - m.cx, b.z - m.cz);
      if (b.base && near < m.r0 * 1.05 && b.h > 6) {
        const kind = rnd(); // < 0,5 residencial com sacadas; < 0,8 só ar-condicionado; resto fachada limpa
        const floors = Math.floor(b.h / 3.2);
        const rail = new THREE.Color(b.c).multiplyScalar(2.1);
        const slab = new THREE.Color(b.c).multiplyScalar(1.35);
        for (const face of ['x', 'z'] as const) {
          const half = face === 'z' ? b.sx / 2 : b.sz / 2; // meia largura da face
          const out = face === 'z' ? b.sz / 2 : b.sx / 2; // distância do centro até a face
          const put = (along: number, y: number, depth: number, len: number, h: number, dep: number, c: THREE.Color | string) => boxes.push({
            x: b.x + (face === 'z' ? along : out + depth), y: b.y + y, z: b.z + (face === 'z' ? out + depth : along),
            sx: face === 'z' ? len : dep, sy: h, sz: face === 'z' ? dep : len, c: col(c),
          });
          for (let k = 1; k < floors; k++) for (let t = -half + 1.7; t <= half - 1.7; t += 3.3) {
            const pick = rnd();
            if (kind < 0.5 && pick < 0.8) {
              put(t, k * 3.2 + 0.82, 0.5, 2.3, 0.12, 1.0, slab);
              put(t, k * 3.2 + 0.94, 0.96, 2.3, 0.8, 0.07, rail);
              put(t - 1.12, k * 3.2 + 0.94, 0.5, 0.07, 0.8, 1.0, rail);
              put(t + 1.12, k * 3.2 + 0.94, 0.5, 0.07, 0.8, 1.0, rail);
              if (pick < 0.3) put(t + 0.6, k * 3.2 + 0.94, 0.45, 0.4, 0.5, 0.4, '#2f7d4f'); // vaso de planta
              else if (pick < 0.45) put(t - 0.5, k * 3.2 + 0.94, 0.4, 0.9, 0.45, 0.5, '#c8ced8'); // condensadora na sacada
            } else if (kind < 0.8 && pick < 0.45) {
              put(t + 0.9, k * 3.2 + 0.7, 0.22, 0.8, 0.5, 0.44, '#c8ced8');
              put(t + 0.9, k * 3.2 + 0.62, 0.22, 0.95, 0.08, 0.5, '#4b5568');
            }
          }
        }
      }
      // só o volume mais alto de cada prédio recebe cobertura
      const next = list[i + 1];
      const hasSetback = b.base && next && !next.base && next.x === b.x && next.z === b.z;
      if (b.base && hasSetback) return;
      if (!b.base && (b.h < 2 || b.sx < 1.5)) return; // cornijas, pináculos e casas de máquinas pequenas não recebem cobertura
      const dist = Math.hypot(b.x - m.cx, b.z - m.cz);
      if (dist > m.r1 * 0.8) return;
      const top = b.y + b.h;
      const add = (to: Piece[], x: number, y: number, z: number, sx: number, sy: number, sz: number, c: string | THREE.Color) =>
        to.push({ x: b.x + x, y: top + y, z: b.z + z, sx, sy, sz, c: col(c) });
      const hx = b.sx / 2; const hz = b.sz / 2;
      const wallC = new THREE.Color(b.c).multiplyScalar(1.5);
      // mureta
      add(boxes, 0, 0, -hz + 0.12, b.sx, 0.55, 0.24, wallC); add(boxes, 0, 0, hz - 0.12, b.sx, 0.55, 0.24, wallC);
      add(boxes, -hx + 0.12, 0, 0, 0.24, 0.55, b.sz, wallC); add(boxes, hx - 0.12, 0, 0, 0.24, 0.55, b.sz, wallC);
      if (b.sx < 3.2 || b.sz < 3.2) return;
      const spot = () => [(rnd() - 0.5) * (b.sx - 2.6), (rnd() - 0.5) * (b.sz - 2.6)] as [number, number];
      // cabine de acesso à cobertura: base, paredes, porta com batente e luz, janelinha, laje com beiral e respiro
      const cabin = (cx: number, cz: number) => {
        add(boxes, cx, 0, cz, 2.9, 0.14, 2.6, '#4b5568');
        add(boxes, cx, 0.14, cz, 2.5, 2.3, 2.2, '#34373d');
        add(boxes, cx, 0.14, cz, 2.56, 0.3, 2.26, '#222429');
        add(boxes, cx, 2.44, cz, 3.0, 0.16, 2.7, '#161c2a');
        add(boxes, cx, 2.6, cz, 2.7, 0.08, 2.4, '#3b4558');
        add(boxes, cx + 0.45, 0.14, cz + 1.11, 1.0, 1.95, 0.05, '#1b2130'); // batente
        add(boxes, cx + 0.45, 0.14, cz + 1.13, 0.84, 1.85, 0.05, '#8a5a34'); // porta
        add(boxes, cx + 0.74, 1.0, cz + 1.16, 0.08, 0.16, 0.04, '#d1d5db'); // maçaneta
        add(boxes, cx - 0.65, 1.25, cz + 1.11, 0.7, 0.55, 0.05, BRIGHT.amber); // janela acesa
        add(boxes, cx - 0.65, 1.2, cz + 1.12, 0.8, 0.06, 0.07, '#1b2130');
        add(boxes, cx + 0.45, 2.15, cz + 1.2, 0.3, 0.12, 0.16, BRIGHT.amber); // luminária sobre a porta
        add(boxes, cx + 1.26, 0.9, cz, 0.05, 0.7, 1.0, '#566179'); // veneziana lateral
        add(cyls, cx - 0.7, 2.68, cz - 0.5, 0.36, 0.5, 0.36, '#9ca3af'); // respiro
        add(cyls, cx - 0.7, 3.18, cz - 0.5, 0.5, 0.08, 0.5, '#6b7280');
      };
      const pad = padAt.get(`${b.x}|${b.z}`) ?? (b.base ? undefined : [...padAt.values()].find((p) => p.bx === b.x && p.bz === b.z));
      if (pad) {
        // prédio com heliponto: a área em volta do círculo recebe os equipamentos de apoio
        const clear = pad.r * 1.3 + 1.2;
        const free = (px: number, pz: number) => Math.hypot(px, pz) > clear && Math.abs(px) < hx - 0.9 && Math.abs(pz) < hz - 0.9;
        const ix = hx - 1.5; const iz = hz - 1.4;
        let cabinDone = false;
        const kit: ((px: number, pz: number) => void)[] = [
          (px, pz) => { cabin(px, pz); cabinDone = true; },
          (px, pz) => { // ar-condicionado
            add(boxes, px, 0, pz, 1.7, 0.12, 1.3, '#4b5568'); add(boxes, px, 0.12, pz, 1.5, 0.95, 1.1, '#aab3c2');
            add(boxes, px, 1.07, pz, 1.3, 0.05, 0.9, '#3b4558'); add(cyls, px, 1.09, pz, 0.8, 0.06, 0.8, '#1b2130');
          },
          (px, pz) => { // armário de combate a incêndio e extintores
            add(boxes, px, 0, pz, 1.3, 1.5, 0.6, '#b91c1c'); add(boxes, px, 1.5, pz, 1.4, 0.08, 0.7, '#7f1d1d');
            add(boxes, px, 0.9, pz + 0.31, 0.5, 0.3, 0.03, '#f8fafc'); add(cyls, px + 0.95, 0, pz, 0.28, 0.7, 0.28, '#dc2626');
          },
          (px, pz) => { // tanque de combustível sobre berço, com bomba
            add(boxes, px, 0, pz, 2.0, 0.3, 1.2, '#4b5568'); add(cyls, px - 0.45, 0.3, pz, 1.0, 1.3, 1.0, '#e5e7eb'); add(cyls, px + 0.5, 0.3, pz, 1.0, 1.3, 1.0, '#e5e7eb');
            add(boxes, px + 1.3, 0, pz, 0.4, 1.1, 0.4, '#facc15'); add(boxes, px, 0.9, pz + 0.52, 1.6, 0.14, 0.04, '#dc2626');
          },
        ];
        // quatro cantos e os meios das bordas; em cada um, o primeiro equipamento que couber
        const spots: [number, number][] = [[-ix, -iz], [ix, -iz], [-ix, iz], [ix, iz], [0, -iz], [0, iz], [-ix, 0], [ix, 0]];
        let n = 0;
        for (const [px, pz] of spots) {
          if (!free(px, pz)) continue;
          kit[n % kit.length](px, pz);
          n++;
        }
        // holofotes nos cantos, apontando para o pouso, e faixa amarela ligando a cabine ao heliponto
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const px = sx * (hx - 0.45); const pz = sz * (hz - 0.45);
          add(boxes, px, 0.55, pz, 0.14, 2.4, 0.14, '#9ca3af'); add(boxes, px - sx * 0.25, 2.85, pz - sz * 0.25, 0.6, 0.3, 0.6, BRIGHT.amber);
          add(boxes, px, 2.95, pz, 0.3, 0.12, 0.3, '#4b5568');
        }
        if (cabinDone) add(boxes, -ix / 2, 0, -iz / 2, 0.5, 0.03, 0.5, '#facc15');
        // faixas de segurança pintadas junto às muretas
        add(boxes, 0, 0, -hz + 0.55, b.sx - 1.4, 0.03, 0.22, '#facc15'); add(boxes, 0, 0, hz - 0.55, b.sx - 1.4, 0.03, 0.22, '#facc15');
        add(boxes, -hx + 0.55, 0, 0, 0.22, 0.03, b.sz - 1.4, '#facc15'); add(boxes, hx - 0.55, 0, 0, 0.22, 0.03, b.sz - 1.4, '#facc15');
        return;
      }
      let [x, z] = spot();
      cabin(x, z);
      // ar-condicionado: gabinete, grelha e dutos
      const acs = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < acs; k++) {
        [x, z] = spot();
        add(boxes, x, 0.12, z, 1.5, 0.95, 1.1, '#aab3c2'); add(boxes, x, 1.07, z, 1.3, 0.05, 0.9, '#3b4558');
        add(boxes, x, 0, z, 1.7, 0.12, 1.3, '#4b5568'); add(boxes, x + 1.6, 0.2, z, 1.8, 0.28, 0.3, '#8792a6');
        add(cyls, x, 1.09, z, 0.8, 0.06, 0.8, '#1b2130');
      }
      // caixas d'água sobre base
      if (rnd() < 0.7) {
        [x, z] = spot();
        const n = rnd() < 0.5 ? 1 : 2;
        for (let k = 0; k < n; k++) {
          add(boxes, x + k * 1.9, 0, z, 1.7, 0.5, 1.7, '#4b5568');
          add(cyls, x + k * 1.9, 0.5, z, 1.5, 1.7, 1.5, k ? '#6b7280' : '#8a93a3'); add(cyls, x + k * 1.9, 2.2, z, 1.6, 0.12, 1.6, '#4b5563');
        }
      }
      // placas solares em fileiras
      if (rnd() < 0.45 && b.sx > 6) {
        [x, z] = spot();
        for (let k = 0; k < 3; k++) { add(boxes, x, 0.35, z + k * 1.15, 3.2, 0.07, 0.9, '#14305c'); add(boxes, x, 0, z + k * 1.15, 0.12, 0.35, 0.12, '#6b7280'); }
      }
      // antena com luz de obstáculo (prédios altos) ou parabólica
      if (top > 24 || rnd() < 0.3) {
        [x, z] = spot();
        const h = top > 24 ? 5 + rnd() * 4 : 2.6;
        add(boxes, x, 0, z, 0.5, 0.3, 0.5, '#4b5568'); add(boxes, x, 0.3, z, 0.14, h, 0.14, '#9ca3af');
        add(boxes, x, 0.3 + h * 0.55, z, 0.9, 0.06, 0.06, '#9ca3af'); add(boxes, x, 0.3 + h * 0.8, z, 0.6, 0.06, 0.06, '#9ca3af');
        add(boxes, x, 0.3 + h, z, 0.26, 0.26, 0.26, BRIGHT.red);
      } else {
        [x, z] = spot();
        add(cyls, x, 0, z, 0.14, 1.1, 0.14, '#9ca3af'); add(cyls, x, 1.0, z, 1.3, 0.14, 1.3, '#d1d5db');
      }
      // luzes de canto nos mais altos
      if (top > 30) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(boxes, sx * (hx - 0.12), 0.55, sz * (hz - 0.12), 0.22, 0.22, 0.22, BRIGHT.red);
      // candidato ao letreiro da cidade: atrás da nossa torre, alto e largo
      const score = (b.x < m.cx - m.bx * 0.5 && b.x > m.cx - m.bx * 1.5 && Math.abs(b.z - m.cz) < m.bz * 0.5 && b.sz > 8 ? top * 2 + b.sz : 0);
      if (score > signScore) { signScore = score; sign = { x: b.x + hx - 0.4, y: top + 0.55, z: b.z, w: b.sz }; }
    });
    return { boxes, cyls, sign: sign as { x: number; y: number; z: number; w: number } | null };
  }, [list, m.cx, m.cz, m.r0, m.r1, m.bz]);

  useEffect(() => {
    const o = new THREE.Object3D();
    for (const [mesh, pieces] of [[boxRef.current, boxes], [cylRef.current, cyls]] as const) {
      if (!mesh) continue;
      pieces.forEach((p, i) => {
        o.position.set(p.x, GROUND_Y + p.y, p.z);
        o.scale.set(p.sx, p.sy, p.sz);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        mesh.setColorAt(i, p.c);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [boxes, cyls]);

  void cityName;
  void sign;
  return (
    <group>
      <instancedMesh key={`b${boxes.length}`} ref={boxRef} args={[BASE_BOX, material, boxes.length]} frustumCulled={false} />
      <instancedMesh key={`c${cyls.length}`} ref={cylRef} args={[CYL, material, cyls.length]} frustumCulled={false} />
    </group>
  );
}

// ---------- Postes ----------
/** Postes de luz azul nas calçadas, nos mesmos pontos em que o chão recebe o clarão. */
export function StreetLamps({ m, shared }: { m: Metrics; shared: Shared }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => shader(shared, FRAG_FLAT), [shared]);
  const pieces = useMemo(() => {
    const out: Piece[] = [];
    const reach = m.r0 + 40;
    const pole = new THREE.Color('#2a2d33');
    const glow = new THREE.Color(0.9, 1.9, 3.6);
    const wire = new THREE.Color('#0a0b0d');
    const side = ROAD / 2 + 0.8; // meio da calçada
    // alongX: rua que corre no eixo x (fica entre quarteirões em z), e vice-versa
    for (const alongX of [true, false]) {
      const block = alongX ? m.bz : m.bx; // distância entre ruas paralelas
      const cross = alongX ? m.bx : m.bz; // distância entre os cruzamentos ao longo desta rua
      const lines = Math.ceil(reach / block);
      for (let l = -lines; l < lines; l++) {
        const axis = (l + 0.5) * block;
        for (const sgn of [-1, 1]) { let prev = NaN; for (let t = -reach + 4.5 - ((-reach) % 9); t < reach; t += 9) {
          const pos = Math.round((t - 4.5) / 9) * 9 + 4.5; // mesmos pontos do clarão no chão
          // nada de poste no meio do cruzamento
          const toCross = Math.abs(((pos / cross - 0.5) % 1 + 1) % 1 - 0.5) * cross;
          if (toCross < ROAD / 2 + 1.6) continue;
          const lat = axis + sgn * side;
          const x = alongX ? pos : lat;
          const z = alongX ? lat : pos;
          if (Math.hypot(x, z) > reach) continue;
          const add = (dx: number, y: number, dz: number, sx: number, sy: number, sz: number, c: THREE.Color) =>
            out.push({ x: m.cx + x + dx, y, z: m.cz + z + dz, sx, sy, sz, c });
          // dois fios até o poste anterior, quando não há cruzamento no meio
          if (pos - prev === 9) for (const wy of [4.05, 4.3]) {
            if (alongX) add(-4.5, wy, 0, 9, 0.035, 0.035, wire); else add(0, wy, -4.5, 0.035, 0.035, 9, wire);
          }
          prev = pos;
          add(0, 4.0, 0, alongX ? 0.14 : 0.7, 0.06, alongX ? 0.7 : 0.14, pole); // cruzeta
          const inward = -sgn * 0.55; // braço aponta para a rua
          add(0, 0, 0, 0.3, 0.3, 0.3, pole);
          add(0, 0.3, 0, 0.13, 4.3, 0.13, pole);
          if (alongX) { add(0, 4.5, inward / 2, 0.1, 0.1, 0.7, pole); add(0, 4.36, inward, 0.34, 0.14, 0.6, glow); }
          else { add(inward / 2, 4.5, 0, 0.7, 0.1, 0.1, pole); add(inward, 4.36, 0, 0.6, 0.14, 0.34, glow); }
        } }
      }
    }
    return out;
  }, [m.bx, m.bz, m.cx, m.cz, m.r0]);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    pieces.forEach((p, i) => {
      o.position.set(p.x, GROUND_Y + p.y, p.z);
      o.scale.set(p.sx, p.sy, p.sz);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, p.c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [pieces]);

  return <instancedMesh key={pieces.length} ref={ref} args={[BASE_BOX, material, pieces.length]} frustumCulled={false} />;
}

// ---------- Parque ----------
const SIGN_DEPTH = 0; // a placa fica sobre estrutura na borda: o parque não perde área
const CONE = (() => { const g = new THREE.ConeGeometry(0.5, 1, 9); g.translate(0, 0.5, 0); return g; })();

/** Reserva natural no quarteirão em frente ao prédio: gramado, bosque, lago, trilhas, bancos e luminárias. */
export function Park({ m, shared, cityName }: { m: Metrics; shared: Shared; cityName: string }) {
  const boxRef = useRef<THREE.InstancedMesh>(null);
  const cylRef = useRef<THREE.InstancedMesh>(null);
  const coneRef = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => shader(shared, FRAG_FLAT), [shared]);
  const px = m.cx + PARK[0] * m.bx;
  const pz = m.cz + PARK[1] * m.bz;
  const lotX = m.bx - ROAD - 3.2;
  const lotZ = m.bz - ROAD - 3.2;
  const { boxes, cyls, cones } = useMemo(() => {
    const rnd = rng(5150);
    const boxes: Piece[] = []; const cyls: Piece[] = []; const cones: Piece[] = [];
    const add = (to: Piece[], x: number, y: number, z: number, sx: number, sy: number, sz: number, c: string | THREE.Color) =>
      to.push({ x: px + x, y, z: pz + z, sx, sy, sz, c: typeof c === 'string' ? new THREE.Color(c) : c });
    add(boxes, 0, 0, 0, lotX, 0.12, lotZ, '#16301d'); // gramado
    add(boxes, 0, 0.12, 0, lotX - 1, 0.03, 1.5, '#b9ad94'); // trilhas em cruz
    add(boxes, 0, 0.12, 0, 1.5, 0.03, lotZ - 1, '#b9ad94');
    // lago com margem
    const lx = -lotX * 0.24; const lz = lotZ * 0.2; const lr = Math.min(lotX, lotZ) * 0.2;
    add(cyls, lx, 0.1, lz, lr * 2.3, 0.06, lr * 1.7, '#8f8674');
    add(cyls, lx, 0.12, lz, lr * 2.1, 0.06, lr * 1.5, new THREE.Color(0.1, 0.32, 0.6));
    add(cyls, lx + lr * 0.3, 0.14, lz - lr * 0.1, lr * 0.9, 0.05, lr * 0.5, new THREE.Color(0.2, 0.5, 0.85));
    // praça central com chafariz
    add(cyls, 0, 0.12, 0, 5, 0.06, 5, '#cfc3a8');
    add(cyls, 0, 0.18, 0, 2.6, 0.5, 2.6, '#8a8272'); add(cyls, 0, 0.6, 0, 2.2, 0.1, 2.2, new THREE.Color(0.2, 0.5, 0.85));
    add(cyls, 0, 0.6, 0, 0.4, 1.3, 0.4, '#8a8272'); add(cyls, 0, 1.9, 0, 1.0, 0.1, 1.0, new THREE.Color(0.45, 0.9, 1.6));
    // bosque: árvores de copa cônica e de copa redonda, longe das trilhas, do lago e da praça
    const greens = ['#14532d', '#166534', '#1b6b3a', '#0f4a2a', '#256b35', '#2d7a3e', '#3b6b2a'];
    let placed = 0;
    for (let i = 0; i < 400 && placed < 95; i++) {
      const x = (rnd() - 0.5) * (lotX - 1.6);
      const z = (rnd() - 0.5) * (lotZ - 1.6);
      if (Math.abs(x) < 1.5 || Math.abs(z) < 1.5 || Math.hypot(x, z) < 3.4) continue;
      if (z > lotZ / 2 - SIGN_DEPTH) continue; // faixa do letreiro
      if (Math.hypot((x - lx) / 1.2, z - lz) < lr * 1.05) continue;
      const k = 0.75 + rnd() * 0.7;
      const g = greens[Math.floor(rnd() * greens.length)];
      add(cyls, x, 0.1, z, 0.28 * k, 1.5 * k, 0.28 * k, '#3f2c1c');
      if (rnd() < 0.55) { // pinheiro
        add(cones, x, 1.0 * k, z, 2.1 * k, 2.4 * k, 2.1 * k, g);
        add(cones, x, 2.3 * k, z, 1.6 * k, 2.0 * k, 1.6 * k, g);
        add(cones, x, 3.5 * k, z, 1.0 * k, 1.5 * k, 1.0 * k, new THREE.Color(g).multiplyScalar(1.25));
      } else { // copa cheia
        add(cyls, x, 1.4 * k, z, 2.3 * k, 1.5 * k, 2.3 * k, g);
        add(cyls, x, 2.7 * k, z, 1.6 * k, 0.9 * k, 1.6 * k, new THREE.Color(g).multiplyScalar(1.25));
      }
      placed++;
    }
    // arbustos, bancos e luminárias ao longo das trilhas
    for (let i = 0; i < 26; i++) add(cyls, (rnd() - 0.5) * (lotX - 2), 0.1, (rnd() - 0.5) * (lotZ - 2 - SIGN_DEPTH) - SIGN_DEPTH / 2, 0.9, 0.55, 0.9, greens[i % greens.length]);
    for (const t of [-0.34, -0.16, 0.16, 0.34]) {
      add(boxes, t * lotX, 0.14, 1.15, 1.5, 0.42, 0.45, '#6b4b34'); add(boxes, t * lotX, 0.5, 1.36, 1.5, 0.4, 0.07, '#6b4b34');
      add(boxes, 1.15, 0.14, t * lotZ, 0.45, 0.42, 1.5, '#6b4b34');
      add(boxes, t * lotX, 0.12, -1.1, 0.12, 2.6, 0.12, '#2a2d33'); add(boxes, t * lotX, 2.7, -1.1, 0.34, 0.26, 0.34, new THREE.Color(0.9, 1.9, 3.6));
    }
    // mureta baixa e portais de entrada
    for (const sgn of [-1, 1]) {
      add(boxes, 0, 0.12, sgn * (lotZ / 2 - 0.15), lotX, 0.5, 0.3, '#34363a'); add(boxes, sgn * (lotX / 2 - 0.15), 0.12, 0, 0.3, 0.5, lotZ, '#34363a');
      add(boxes, -1.3, 0.12, sgn * (lotZ / 2 - 0.15), 0.5, 2.6, 0.5, '#d9d6cd'); add(boxes, 1.3, 0.12, sgn * (lotZ / 2 - 0.15), 0.5, 2.6, 0.5, '#d9d6cd');
      add(boxes, 0, 2.6, sgn * (lotZ / 2 - 0.15), 3.4, 0.4, 0.6, '#d9d6cd');
    }
    return { boxes, cyls, cones };
  }, [px, pz, lotX, lotZ]);

  useEffect(() => {
    const o = new THREE.Object3D();
    for (const [mesh, pieces] of [[boxRef.current, boxes], [cylRef.current, cyls], [coneRef.current, cones]] as const) {
      if (!mesh) continue;
      pieces.forEach((p, i) => {
        o.position.set(p.x, GROUND_Y + p.y, p.z);
        o.scale.set(p.sx, p.sy, p.sz);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        mesh.setColorAt(i, p.c);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }, [boxes, cyls, cones]);

  return (
    <group>
      <instancedMesh key={`pb${boxes.length}`} ref={boxRef} args={[BASE_BOX, material, boxes.length]} frustumCulled={false} />
      <instancedMesh key={`pc${cyls.length}`} ref={cylRef} args={[CYL, material, cyls.length]} frustumCulled={false} />
      <instancedMesh key={`pk${cones.length}`} ref={coneRef} args={[CONE, material, cones.length]} frustumCulled={false} />
      <WelcomeSign x={px} z={pz - lotZ / 2 + 0.7} width={lotX * 0.9} name={cityName.toUpperCase()} />
    </group>
  );
}

/**
 * Placa de boas-vindas: painel preto com letras amarelas, em pé sobre uma estrutura metálica na borda
 * do parque do lado do prédio. Fica acima das copas, então o parque inteiro aparece na frente dela.
 */
function WelcomeSign({ x, z, width, name }: { x: number; z: number; width: number; name: string }) {
  const big = Math.min(4.2, (width * 1.5) / Math.max(6, name.length));
  const small = big * 0.36;
  const H = big + small + 1.5; // altura do painel
  const clear = 6.2; // vão livre: mais alto que as árvores
  const posts = [-0.46, -0.16, 0.16, 0.46];
  const bulbs = Math.round(width / 1.6);
  const STEEL = '#3a3d42';
  return (
    <group position={[x, GROUND_Y + 0.12, z]}>
      {/* pilares em treliça: dois montantes por apoio, travessas e sapata */}
      {posts.map((k) => (
        <group key={k} position={[k * width, 0, 0]}>
          <Box c="#5f6267" p={[0, 0.2, -0.4]} s={[1.3, 0.4, 1.9]} shadow={false} />
          <Box c={STEEL} p={[0, (clear + H) / 2, 0]} s={[0.26, clear + H - 0.1, 0.26]} shadow={false} />
          <Box c={STEEL} p={[0, (clear + H) / 2, -0.9]} s={[0.22, clear + H, 0.22]} shadow={false} />
          {[0.18, 0.4, 0.62, 0.84].map((t) => (
            <Box key={t} c={STEEL} p={[0, (clear + H) * t, -0.45]} s={[0.12, 0.12, 0.9]} shadow={false} />
          ))}
          <Box c={STEEL} p={[0, clear * 0.5, -0.45]} s={[0.1, clear * 0.62, 0.1]} r={[0.9, 0, 0]} shadow={false} />
        </group>
      ))}
      {/* vigas horizontais e passarela de manutenção */}
      <Box c={STEEL} p={[0, clear - 0.2, -0.45]} s={[width, 0.2, 0.2]} shadow={false} />
      <Box c={STEEL} p={[0, clear + H + 0.1, -0.45]} s={[width, 0.2, 0.2]} shadow={false} />
      <Box c="#5f6267" p={[0, clear - 0.45, 0.55]} s={[width, 0.08, 0.9]} shadow={false} />
      <Box c={STEEL} p={[0, clear - 0.05, 0.98]} s={[width, 0.05, 0.05]} shadow={false} />
      {/* painel reto, preso na frente dos pilares (a estrutura fica toda atrás dele) */}
      <group position={[0, clear, 0.42]}>
        <Box c="#facc15" p={[0, H / 2, -0.1]} s={[width + 0.5, H + 0.5, 0.16]} emissive={0.9} shadow={false} />
        <Box c="#0a0a0b" p={[0, H / 2, 0]} s={[width, H, 0.2]} shadow={false} />
        <TextPlane text="BEM-VINDOS A" color="#f2efe8" height={small} glow={false} position={[0, H - 0.75 - small / 2, 0.12]} />
        <TextPlane text={name} color="#facc15" height={big} position={[0, 0.55 + big / 2, 0.12]} />
        <Box c="#facc15" p={[0, 0.55 + big + 0.22, 0.11]} s={[width * 0.5, 0.07, 0.03]} emissive={2} shadow={false} />
        {Array.from({ length: bulbs }, (_, i) => -width / 2 + 0.5 + (i * (width - 1)) / (bulbs - 1)).map((bx) => (
          <Box key={bx} c="#fef3c7" p={[bx, 0.2, 0.12]} s={[0.22, 0.16, 0.06]} emissive={2.6} shadow={false} />
        ))}
      </group>
      {/* refletores na passarela, apontados para o painel */}
      {posts.map((k) => (
        <group key={`r${k}`} position={[(k + 0.15) * width * 0.92, clear - 0.4, 0.9]}>
          <Box c="#1a1b1d" p={[0, 0.05, 0]} s={[0.4, 0.3, 0.4]} shadow={false} />
          <Box c="#fef3c7" p={[0, 0.3, -0.12]} s={[0.3, 0.12, 0.2]} emissive={2.4} shadow={false} />
        </group>
      ))}
    </group>
  );
}
