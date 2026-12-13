import * as THREE from 'three';
import type { ReactNode } from 'react';
import { FLOORS } from '../game/catalog.ts';

// Geometrias e materiais compartilhados: poucas alocações na GPU, cena leve.
export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
  sphere: new THREE.SphereGeometry(0.5, 16, 12),
  cone: new THREE.ConeGeometry(0.5, 1, 10),
  plane: new THREE.PlaneGeometry(1, 1),
  capsule: new THREE.CapsuleGeometry(0.5, 1, 4, 10),
};

const mats = new Map<string, THREE.Material>();

export interface MatOpts { emissive?: number; rough?: number; metal?: number; opacity?: number }

export function mat(color: string, o: MatOpts = {}): THREE.Material {
  const key = `${color}|${o.emissive ?? 0}|${o.rough ?? 0.7}|${o.metal ?? 0}|${o.opacity ?? 1}`;
  let m = mats.get(key);
  if (!m) {
    const sm = new THREE.MeshStandardMaterial({
      color, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0,
      transparent: (o.opacity ?? 1) < 1, opacity: o.opacity ?? 1,
      depthWrite: (o.opacity ?? 1) >= 1,
    });
    if (o.emissive) {
      sm.emissive = new THREE.Color(color);
      sm.emissiveIntensity = o.emissive;
      sm.toneMapped = false;
    }
    m = sm;
    mats.set(key, m);
  }
  return m;
}

type V3 = [number, number, number];
interface PrimProps extends MatOpts {
  p?: V3; s?: V3; r?: V3; c: string; shadow?: boolean; children?: ReactNode;
}

const prim = (geo: THREE.BufferGeometry) =>
  function Prim({ p, s, r, c, shadow = true, ...o }: PrimProps) {
    return <mesh geometry={geo} material={mat(c, o)} position={p} scale={s} rotation={r} castShadow={shadow && (o.opacity ?? 1) >= 1} receiveShadow />;
  };

export const Box = prim(GEO.box);
export const Cyl = prim(GEO.cyl);
export const Ball = prim(GEO.sphere);
export const Cone = prim(GEO.cone);

// ---------- Texturas procedurais ----------
const floorTex = new Map<string, THREE.CanvasTexture>();

export function floorTexture(id: string): THREE.CanvasTexture {
  let t = floorTex.get(id);
  if (t) return t;
  const def = FLOORS[id] ?? FLOORS.concrete;
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  g.fillStyle = def.a;
  g.fillRect(0, 0, S, S);
  if (def.pattern === 'checker') {
    g.fillStyle = def.b;
    g.fillRect(0, 0, S / 2, S / 2);
    g.fillRect(S / 2, S / 2, S / 2, S / 2);
  } else if (def.pattern === 'grid') {
    g.strokeStyle = def.b;
    g.globalAlpha = 0.55;
    g.lineWidth = 2;
    g.strokeRect(1, 1, S - 2, S - 2);
    g.globalAlpha = 0.18;
    g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.moveTo(0, S / 2); g.lineTo(S, S / 2); g.stroke();
  } else if (def.pattern === 'planks') {
    g.fillStyle = def.b;
    for (let i = 0; i < 4; i++) g.fillRect(0, i * 32 + 1, S, 14);
    g.fillStyle = 'rgba(0,0,0,.35)';
    for (let i = 0; i < 4; i++) { g.fillRect(0, i * 32, S, 2); g.fillRect((i * 53) % S, i * 32, 2, 32); }
  } else if (def.pattern === 'marble') {
    g.strokeStyle = def.b;
    g.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      g.globalAlpha = 0.25 + (i % 3) * 0.15;
      g.beginPath();
      g.moveTo((i * 37) % S, 0);
      g.bezierCurveTo((i * 61) % S, S * 0.3, (i * 23) % S, S * 0.6, (i * 47) % S, S);
      g.stroke();
    }
    g.globalAlpha = 0.5;
    g.strokeRect(0, 0, S, S);
  }
  t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  floorTex.set(id, t);
  return t;
}

const textTex = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();

/** Texto como textura (sem baixar fontes): letreiros neon e nomes das salas. */
export function textTexture(text: string, color: string, glow = true): { tex: THREE.CanvasTexture; aspect: number } {
  const key = `${text}|${color}|${glow}`;
  let t = textTex.get(key);
  if (t) return t;
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d')!;
  const font = '800 64px "Segoe UI", system-ui, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 48;
  cv.width = w;
  cv.height = 112;
  g.font = font;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  if (glow) { g.shadowColor = color; g.shadowBlur = 22; }
  g.fillStyle = color;
  g.fillText(text, w / 2, 58);
  if (glow) { g.shadowBlur = 8; g.fillStyle = '#ffffff'; g.globalAlpha = 0.85; g.fillText(text, w / 2, 58); }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  t = { tex, aspect: w / 112 };
  textTex.set(key, t);
  return t;
}

export function TextPlane({ text, color, height = 0.5, glow = true, ...rest }: { text: string; color: string; height?: number; glow?: boolean; position?: V3; rotation?: V3 }) {
  const { tex, aspect } = textTexture(text, color, glow);
  return (
    <mesh {...rest} geometry={GEO.plane} scale={[height * aspect, height, 1]}>
      <meshBasicMaterial map={tex} transparent toneMapped={false} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ---------- Telas (monitores, telões, quadros) ----------
export type ScreenKind = 'code' | 'chart' | 'dash' | 'board' | 'game' | 'menu' | 'terminal';
const screenTex = new Map<string, THREE.CanvasTexture>();

/** Conteúdo desenhado para telas: dá vida aos monitores sem custo de luz. `seed` varia o desenho. */
export function screenTexture(kind: ScreenKind, color: string, alt: string, seed = 0): THREE.CanvasTexture {
  const key = `${kind}|${color}|${alt}|${seed}`;
  let t = screenTex.get(key);
  if (t) return t;
  const W = 256;
  const H = 160;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  let s = (seed + 1) * 9301;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const palette = [color, alt, '#e5e7eb', '#fbbf24', '#f472b6'];
  g.fillStyle = kind === 'board' ? '#f1f5f9' : '#0b1020';
  g.fillRect(0, 0, W, H);
  if (kind === 'code' || kind === 'terminal') {
    g.fillStyle = '#111a30';
    g.fillRect(0, 0, W, 14);
    ['#ef4444', '#fbbf24', '#34d399'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(9 + i * 11, 7, 3, 0, 7); g.fill(); });
    if (kind === 'code') { g.fillStyle = '#0e1528'; g.fillRect(0, 14, 44, H); }
    for (let y = 22; y < H - 6; y += 9) {
      let x = kind === 'code' ? 52 + Math.floor(rnd() * 4) * 10 : 8;
      if (kind === 'code') { g.fillStyle = '#33415580'; g.fillRect(6, y, 8 + rnd() * 26, 3); }
      const n = 1 + Math.floor(rnd() * 4);
      for (let i = 0; i < n && x < W - 20; i++) {
        const w = 10 + rnd() * 46;
        g.fillStyle = kind === 'terminal' ? (i === 0 ? '#34d399' : '#94a3b8') : palette[Math.floor(rnd() * palette.length)];
        g.globalAlpha = 0.9;
        g.fillRect(x, y, Math.min(w, W - x - 8), 4);
        x += w + 6;
      }
    }
    g.globalAlpha = 1;
  } else if (kind === 'chart' || kind === 'dash') {
    g.fillStyle = '#111a30';
    g.fillRect(0, 0, W, 16);
    g.fillStyle = color;
    g.fillRect(8, 5, 60, 6);
    const panels = kind === 'dash' ? [[8, 24, 116, 60], [132, 24, 116, 60], [8, 92, 240, 60]] : [[8, 24, 240, 128]];
    panels.forEach(([x, y, w, h], pi) => {
      g.fillStyle = '#0f172a';
      g.fillRect(x, y, w, h);
      g.strokeStyle = '#1e293b';
      g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      if (pi % 2 === 0) {
        g.strokeStyle = pi ? alt : color;
        g.lineWidth = 2.5;
        g.beginPath();
        let v = 0.5;
        for (let i = 0; i <= 12; i++) { v = Math.max(0.12, Math.min(0.9, v + (rnd() - 0.42) * 0.3)); g[i ? 'lineTo' : 'moveTo'](x + 6 + (i / 12) * (w - 12), y + h - 6 - v * (h - 14)); }
        g.stroke();
      } else {
        const n = 7;
        for (let i = 0; i < n; i++) {
          const bh = (0.25 + rnd() * 0.7) * (h - 14);
          g.fillStyle = i % 2 ? alt : color;
          g.fillRect(x + 8 + i * ((w - 16) / n), y + h - 6 - bh, (w - 16) / n - 4, bh);
        }
      }
    });
  } else if (kind === 'board') {
    g.strokeStyle = '#1f2937';
    g.lineWidth = 2;
    const boxes = [[18, 20, 60, 30], [100, 20, 60, 30], [182, 20, 56, 30], [58, 96, 64, 32], [146, 96, 64, 32]];
    boxes.forEach(([x, y, w, h], i) => { g.strokeStyle = i % 2 ? '#2563eb' : '#1f2937'; g.strokeRect(x, y, w, h); g.fillStyle = '#64748b'; g.fillRect(x + 8, y + 10, w - 22, 3); g.fillRect(x + 8, y + 18, w - 34, 3); });
    g.strokeStyle = '#dc2626';
    g.beginPath(); g.moveTo(78, 35); g.lineTo(100, 35); g.moveTo(160, 35); g.lineTo(182, 35); g.moveTo(48, 50); g.lineTo(90, 96); g.moveTo(210, 50); g.lineTo(178, 96); g.stroke();
    ['#fde047', '#86efac', '#f9a8d4'].forEach((c, i) => { g.fillStyle = c; g.fillRect(14 + i * 22, 132, 18, 18); });
  } else if (kind === 'game') {
    for (let i = 0; i < 40; i++) { g.fillStyle = '#ffffff'; g.globalAlpha = 0.3 + rnd() * 0.6; g.fillRect(rnd() * W, rnd() * H, 2, 2); }
    g.globalAlpha = 1;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) { g.fillStyle = [color, alt, '#f472b6'][r]; g.fillRect(28 + c * 26, 18 + r * 20, 14, 10); }
    g.fillStyle = '#e5e7eb';
    g.fillRect(116, 138, 26, 8); g.fillRect(126, 130, 6, 8);
    g.fillStyle = '#fbbf24';
    g.fillRect(128, 96, 3, 14);
  } else {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      g.fillStyle = palette[(r + c * 2 + seed) % palette.length];
      g.globalAlpha = 0.85;
      g.fillRect(14 + c * 60, 12 + r * 37, 46, 26);
    }
    g.globalAlpha = 1;
  }
  t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  screenTex.set(key, t);
  return t;
}

/** Tela plana com conteúdo. Fica virada para +Z. */
export function Screen({ kind, color, alt, seed = 0, p, s, r }: { kind: ScreenKind; color: string; alt: string; seed?: number; p: V3; s: [number, number]; r?: V3 }) {
  return (
    <mesh geometry={GEO.plane} position={p} rotation={r} scale={[s[0], s[1], 1]}>
      <meshBasicMaterial map={screenTexture(kind, color, alt, seed)} toneMapped={false} />
    </mesh>
  );
}
