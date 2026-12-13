// Prédio e cidade ao redor: o escritório é o último andar de uma torre.
// Tudo procedural (sem texturas nem modelos) e desenhado em poucas chamadas: serve para celular.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Brand, Layout } from '../../../shared/types.ts';
import { Box, TextPlane } from './prims.tsx';
import { Park, Parking, Pedestrians, Rooftops, StreetLamps, StreetLife } from './CityLife.tsx';

export const TOWER_FLOORS = 8;
const FLOOR_H = 3.2;
const SLAB = 0.4; // base da laje do escritório (ver Building)
export const TOWER_H = TOWER_FLOORS * FLOOR_H;
export const GROUND_Y = -SLAB - TOWER_H;
export const ROAD = 8; // largura da rua
const ROOF_Y = 3.5;

/** Medidas da cidade a partir do tamanho do escritório: a torre ocupa exatamente o quarteirão central. */
export function cityMetrics(layout: Layout) {
  const tw = layout.width + 1.2;
  const td = layout.depth + 1.2;
  const bx = Math.max(30, Math.ceil(tw + 3 + ROAD));
  const bz = Math.max(30, Math.ceil(td + 3 + ROAD));
  const r1 = Math.max(130, Math.max(bx, bz) * 3);
  return { tw, td, bx, bz, r0: r1 * 0.45, r1, cx: layout.width / 2, cz: layout.depth / 2 };
}
export type Metrics = ReturnType<typeof cityMetrics>;
/** Quarteirão reservado ao estacionamento (em quarteirões a partir da torre). */
export const PARKING: [number, number] = [1, -1];
/** Quarteirão do parque: em frente ao prédio, do lado da câmera. */
export const PARK: [number, number] = [0, 1];

// ---------- Shaders ----------
const VERT = /* glsl */ `
varying vec3 vW;
varying vec3 vN;
varying vec3 vC;
varying vec3 vL;
flat varying float vStyle; // sorteio por prédio, igual em todos os pixels dele (não pisca)
void main() {
  vec4 p = vec4(position, 1.0);
  vStyle = 0.0;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    vStyle = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
  #endif
  vec4 w = modelMatrix * p;
  vW = w.xyz;
  vN = normal;
  vL = position;
  #ifdef USE_INSTANCING_COLOR
    vC = instanceColor;
  #else
    vC = vec3(1.0);
  #endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const COMMON = /* glsl */ `
uniform vec2 uCenter;
uniform float uR0;
uniform float uR1;
uniform vec3 uFade;
uniform vec3 uAccent;
uniform vec3 uAccent2;
uniform float uGround;
varying vec3 vW;
varying vec3 vN;
varying vec3 vC;
varying vec3 vL;
flat varying float vStyle;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float faceShade() { return vN.y > 0.5 ? 1.0 : (abs(vN.x) > 0.5 ? 0.78 : 0.56); }
// some no horizonte: mistura com a cor de fundo conforme a distância ao prédio
vec3 fade(vec3 c) { return mix(c, uFade, smoothstep(uR0, uR1, length(vW.xz - uCenter))); }
`;

/**
 * Fachadas com janelas acesas. uTint/uLit/uGlow diferenciam a nossa torre dos vizinhos.
 * As bordas das janelas são suavizadas e, quando as janelas ficam menores que um pixel,
 * a fachada vira a cor média: sem isso a imagem cintila ao mover a câmera.
 */
const FRAG_BUILDING = /* glsl */ `
${COMMON}
uniform vec3 uTint;
uniform float uLit;
uniform float uGlow;
uniform float uStyle; // < 0: cada prédio sorteia o seu (0 vidro, 1 concreto, 2 tijolo, 3 faixas)
void main() {
  // desenho da fachada (0 a 7); "style" é o comportamento base: 0 vidro, 1 parede com janelas, 2 blocos de pedra, 3 faixas
  float si = uStyle >= 0.0 ? uStyle : floor(vStyle * 8.0);
  float style = si < 3.5 ? si : (si < 6.5 ? 1.0 : 3.0);
  vec3 base = vC * uTint;
  vec3 col;
  if (vN.y > 0.5) {
    // cobertura: manta com granulado, juntas e mureta
    vec2 e = 0.5 - abs(vL.xz);
    float grain = vnoise(vW.xz * 1.7) * 0.5 + vnoise(vW.xz * 6.0) * 0.5;
    col = base * (0.8 + 0.55 * grain);
    vec2 t = abs(fract(vW.xz / 3.0) - 0.5);
    col *= 1.0 - 0.2 * step(0.47, max(t.x, t.y));
    col = mix(col, base * 1.9 + 0.03, step(min(e.x, e.y), 0.03));
  } else {
    float u = abs(vN.x) > 0.5 ? vW.z : vW.x;
    float v = vW.y - uGround;
    float side = abs(vN.x) > 0.5 ? 13.0 : 0.0;
    float shade = faceShade();
    // medidas da janela conforme o estilo
    // largura da coluna e recorte da janela (x0, x1, y0, y1) de cada desenho:
    // 0 pele de vidro · 1 janelas recortadas · 2 pedra com janelas estreitas · 3 faixas contínuas
    // 4 pilares verticais com frestas altas · 5 janelões quadrados · 6 janelas duplas baixas · 7 faixas finas escuras
    float cw = si < 0.5 ? 1.86 : si < 1.5 ? 2.29 : si < 2.5 ? 2.86 : si < 3.5 ? 2.29 : si < 4.5 ? 1.2 : si < 5.5 ? 3.5 : si < 6.5 ? 2.7 : 2.29;
    vec4 w4 = si < 0.5 ? vec4(0.05, 0.95, 0.08, 0.94) : si < 1.5 ? vec4(0.16, 0.84, 0.34, 0.8) : si < 2.5 ? vec4(0.27, 0.73, 0.3, 0.78)
      : si < 3.5 ? vec4(-1.0, 2.0, 0.42, 0.84) : si < 4.5 ? vec4(0.32, 0.68, 0.04, 0.97) : si < 5.5 ? vec4(0.1, 0.9, 0.2, 0.88)
      : si < 6.5 ? vec4(0.1, 0.9, 0.4, 0.74) : vec4(-1.0, 2.0, 0.3, 0.6);
    vec2 g = vec2(u / cw, v / 3.2);
    vec2 fw = max(fwidth(g), vec2(1e-4));
    vec2 cell = floor(g);
    vec2 f = fract(g);
    float wx = smoothstep(w4.x - fw.x, w4.x + fw.x, f.x) * (1.0 - smoothstep(w4.y - fw.x, w4.y + fw.x, f.x));
    float wy = smoothstep(w4.z - fw.y, w4.z + fw.y, f.y) * (1.0 - smoothstep(w4.w - fw.y, w4.w + fw.y, f.y));
    float upper = step(3.2, v);
    float win = wx * wy * upper;
    float detail = 1.0 - smoothstep(0.22, 0.5, max(fw.x, fw.y));

    // parede: concreto manchado, tijolo, montantes de vidro ou faixas lisas
    float grime = 0.86 + 0.22 * vnoise(vec2(u * 0.9, v * 0.35)) - 0.1 * vnoise(vec2(u * 5.0, v * 5.0)) * detail;
    vec3 wall = base * shade * grime;
    if (style > 1.5 && style < 2.5) {
      vec2 b = vec2(u / 0.55 + step(1.0, mod(floor(v / 0.24), 2.0)) * 0.5, v / 0.24);
      vec2 fb = fwidth(b);
      float brickDetail = 1.0 - smoothstep(0.25, 0.6, max(fb.x, fb.y));
      float mortar = step(0.07, fract(b.x)) * step(0.14, fract(b.y));
      vec3 brick = (base * vec3(1.12, 1.08, 1.0) + vec3(0.012)) * (0.82 + 0.36 * hash(floor(b))) * shade;
      wall = mix(brick * 0.92, mix(base * 0.5 * shade, brick, mortar), brickDetail);
    } else if (style < 0.5) {
      wall = base * 0.55 * shade;
    } else {
      wall *= 1.0 - 0.28 * (1.0 - smoothstep(0.03, 0.07, f.y)) * upper * detail; // friso de cada andar
    }

    // janela: vidro com reflexo, luz acesa, persiana, alguém lá dentro, caixilho
    float r = hash(cell + side);
    float lit = step(1.0 - uLit, r);
    vec2 q = vec2((f.x - w4.x) / (w4.y - w4.x), (f.y - w4.z) / (w4.w - w4.z)); // 0..1 dentro da janela
    if (style > 2.5) q.x = fract(u / 2.29);
    vec3 glass = mix(base * 0.4, vec3(0.06, 0.075, 0.1), q.y) * (0.75 + 0.5 * hash(cell * 1.3 + side));
    glass += vec3(0.035, 0.045, 0.06) * smoothstep(0.55, 1.0, q.y) * (style < 0.5 ? 1.6 : 0.8);
    vec3 warm = mix(vec3(1.0, 0.72, 0.3), vec3(1.0, 0.93, 0.78), hash(cell.yx + 3.0)) * uGlow * (0.72 + 0.28 * r);
    float blind = step(0.45, hash(cell + 7.0)) * step(1.0 - 0.55 * hash(cell + 9.0), q.y);
    float slats = 0.78 + 0.22 * step(0.5, fract(q.y * 14.0));
    vec3 inside = mix(warm, warm * 0.55 * slats, blind * detail);
    float person = step(hash(cell + 21.0), 0.22) * (1.0 - smoothstep(0.05, 0.08, abs(q.x - 0.3 - 0.4 * hash(cell + 4.0)))) * (1.0 - step(0.55, q.y));
    inside *= 1.0 - 0.6 * person * detail;
    vec3 pane = mix(glass, inside, lit);
    float frame = max(max(1.0 - smoothstep(0.0, 0.06, q.x), smoothstep(0.94, 1.0, q.x)), max(1.0 - smoothstep(0.0, 0.07, q.y), smoothstep(0.93, 1.0, q.y)));
    float cross_ = style > 0.5 && style < 2.5 ? 1.0 - smoothstep(0.015, 0.035, abs(q.x - 0.5)) : 0.0;
    pane = mix(pane, base * 0.35 * shade, (style > 2.5 ? 1.0 - smoothstep(0.03, 0.06, q.x) : max(frame, cross_)) * detail);

    vec3 detailed = mix(wall, pane, win);
    float cover = (w4.y - w4.x > 1.5 ? 1.0 : w4.y - w4.x) * (w4.w - w4.z);
    vec3 average = mix(wall, mix(glass, warm * 0.8, uLit), cover * upper);
    col = mix(average, detailed, detail);
    // térreo: vitrines
    float shop = (1.0 - upper) * smoothstep(0.12, 0.2, f.y) * (1.0 - smoothstep(0.78, 0.86, f.y));
    col = mix(col, vec3(1.0, 0.74, 0.36) * 0.6, shop * step(0.3, fract(u / 6.4)));
  }
  gl_FragColor = vec4(fade(col), 1.0);
  #include <colorspace_fragment>
}`;

/** Chão: ruas, faixas, calçadas, lotes e o brilho dos postes. */
const FRAG_GROUND = /* glsl */ `
${COMMON}
uniform vec2 uBlock;
void main() {
  vec2 q = vW.xz - uCenter;
  vec2 m = abs(mod(q + uBlock * 0.5, uBlock) - uBlock * 0.5); // distância ao centro do quarteirão
  vec2 e = uBlock * 0.5 - m; // distância ao eixo da rua mais próxima, por eixo
  float half_ = ${(ROAD / 2).toFixed(1)};
  bool roadX = e.x < half_;
  bool roadZ = e.y < half_;
  vec3 asphalt = vec3(0.03, 0.031, 0.034);
  vec3 lamp = vec3(0.22, 0.52, 1.0); // luz azul dos postes
  vec3 col;
  if (roadX || roadZ) {
    col = asphalt;
    bool cross = roadX && roadZ;
    if (!cross) {
      float d = roadX ? e.x : e.y; // distância ao eixo
      float along = roadX ? q.y : q.x;
      float gap = roadX ? e.y : e.x; // distância ao cruzamento
      col += vec3(0.5, 0.42, 0.16) * step(d, 0.12) * step(0.5, fract(along / 3.0)); // faixa central tracejada
      col += vec3(0.16) * step(half_ - 0.35, d) * step(d, half_ - 0.2); // borda
      col += lamp * 0.085 * smoothstep(0.0, half_, d); // clarão dos postes sobre o asfalto
      // faixa de pedestres perto do cruzamento
      col += vec3(0.22) * step(half_ + 0.6, gap) * step(gap, half_ + 2.2) * step(0.5, fract(d / 0.9)) ;
    }
  } else {
    float side = min(e.x, e.y) - half_; // quanto já entrou no quarteirão
    if (side < 1.6) {
      col = vec3(0.07, 0.071, 0.075) + lamp * 0.06; // calçada
      // postes: pontos de luz ao longo da calçada
      float along = e.x < e.y ? q.y : q.x;
      float s = abs(fract(along / 9.0) - 0.5) * 9.0;
      col += lamp * 0.95 * exp(-(s * s + (side - 0.8) * (side - 0.8)) * 0.9);
    } else {
      col = vec3(0.024, 0.025, 0.027); // lote
    }
  }
  gl_FragColor = vec4(fade(col), 1.0);
  #include <colorspace_fragment>
}`;

/** Cor chapada por instância (carros, pedestres, faróis). Cores acima de 1 são luzes e não recebem sombra. */
export const FRAG_FLAT = /* glsl */ `
${COMMON}
void main() {
  vec3 c = vC * (max(vC.r, max(vC.g, vC.b)) > 1.05 ? 1.0 : faceShade());
  if (vN.y > 0.5 && max(vC.r, max(vC.g, vC.b)) <= 1.05) c += 0.1 * smoothstep(0.2, 0.5, 0.5 - abs(vL.x)) * smoothstep(0.1, 0.5, 0.5 - abs(vL.z)); // reflexo no teto e no capô
  gl_FragColor = vec4(fade(c), 1.0);
  #include <colorspace_fragment>
}`;

function useCityUniforms(layout: Layout, brand: Brand) {
  const m = useMemo(() => cityMetrics(layout), [layout.width, layout.depth]);
  const uniforms = useMemo(() => ({
    uCenter: { value: new THREE.Vector2() }, uR0: { value: 1 }, uR1: { value: 2 }, uGround: { value: GROUND_Y },
    uFade: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uAccent2: { value: new THREE.Color() },
    uBlock: { value: new THREE.Vector2() },
  }), []);
  uniforms.uCenter.value.set(m.cx, m.cz);
  uniforms.uR0.value = m.r0;
  uniforms.uR1.value = m.r1;
  uniforms.uBlock.value.set(m.bx, m.bz);
  uniforms.uFade.value.set(brand.background);
  uniforms.uAccent.value.set(brand.primary);
  uniforms.uAccent2.value.set(brand.secondary);
  return { m, uniforms };
}

export type Shared = ReturnType<typeof useCityUniforms>['uniforms'];
export const shader = (shared: Shared, fragmentShader: string, extra: Record<string, THREE.IUniform> = {}) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms: { ...shared, ...extra }, toneMapped: false });

// gerador determinístico: a cidade é a mesma para todo mundo
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export const BASE_BOX = (() => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; })();
// Cinco famílias de cor; a proporção de cada uma é definida no rodízio de makeSkyline.
const TONES: string[][] = [
  ['#0f1011', '#17181a', '#1f2023'], // preto
  ['#2e3034', '#3a3d42', '#474a50'], // cinza escuro
  ['#63666b', '#7b7e83', '#909397'], // cinza médio
  ['#d6d5d0', '#e6e4de', '#f2efe8'], // branco
  ['#e3d9c3', '#d4c8ad', '#c2b598'], // creme
];
const FACADES = TONES.flat();

export interface Block { x: number; z: number; sx: number; sz: number; y: number; h: number; c: string; ring: number; base: boolean; shopX?: boolean; shopZ?: boolean; tower?: boolean }

/** Todos os prédios vizinhos, sempre na mesma ordem e com as mesmas medidas. */
export function makeSkyline(m: Metrics): Block[] {
    const rnd = rng(20261112);
    const out: Block[] = [];
    // rodízio: cada família de cor e cada estrutura aparece na mesma proporção
    let colorTurn = 0;
    let shapeTurn = 0;
    let towerTurn = 0;
    // a cada 10 volumes: 4 pretos, 2 cinza-escuros, 1 cinza-médio, 2 brancos e 1 creme
    const ORDER = [0, 3, 1, 0, 2, 0, 3, 1, 0, 4];
    const nextColor = (): string => { const g = TONES[ORDER[colorTurn % ORDER.length]]; colorTurn++; return g[Math.floor(rnd() * g.length)]; };
    const lotX = m.bx - ROAD - 3.2;
    const lotZ = m.bz - ROAD - 3.2;
    const span = Math.ceil((m.r1 + 10) / Math.min(m.bx, m.bz));
    const floors = (h: number) => Math.max(2, Math.round(h / FLOOR_H)) * FLOOR_H;
    for (let i = -span; i <= span; i++) for (let j = -span; j <= span; j++) {
      if (i === 0 && j === 0) continue; // quarteirão da nossa torre
      if (i === PARKING[0] && j === PARKING[1]) continue; // estacionamento
      if (i === PARK[0] && j === PARK[1]) continue; // parque
      const bx = m.cx + i * m.bx;
      const bz = m.cz + j * m.bz;
      if (Math.hypot(bx - m.cx, bz - m.cz) > m.r1 + 12) continue;
      const ring = Math.max(Math.abs(i), Math.abs(j));
      // vizinhos colados ficam abaixo do nosso andar; mais longe a cidade cresce e passa da nossa altura
      const cap = ring === 1 ? TOWER_H * 0.8 : TOWER_H * (1.15 + Math.min(ring, 4) * 0.2);
      const kind = rnd();
      // divisão do quarteirão: um arranha-céu, duas torres ou vários prédios menores
      const nx = kind < 0.16 ? 1 : kind < 0.4 ? 2 : Math.max(2, Math.round(lotX / 8));
      const nz = kind < 0.16 ? 1 : kind < 0.4 ? 1 : Math.max(2, Math.round(lotZ / 8));
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
        const hr = rnd();
        const shrink = 0.78 + rnd() * 0.16;
        const c = nextColor();
        if (rnd() < 0.06 && nx * nz > 2) continue; // um ou outro lote vazio
        const w = (lotX / nx) * shrink;
        const d = (lotZ / nz) * shrink;
        const x = bx - lotX / 2 + (lotX / nx) * (a + 0.5);
        const z = bz - lotZ / 2 + (lotZ / nz) * (b + 0.5);
        // o quarteirão entre a câmera e o parque fica baixo, para o parque e a placa aparecerem
        const low = i === PARK[0] && j === PARK[1] + 1;
        const h = floors(low ? 6.4 + hr * 3.2 : nx * nz <= 2 ? cap * (0.6 + hr * 0.4) : Math.min(cap, 7 + hr * hr * cap * 0.9));
        const tower = nx * nz <= 2;
        const c2 = nextColor();
        // volume principal: térreo comercial nas faces que dão para a rua e ficam viradas para a câmera
        const main = (hh: number) => out.push({ x, z, sx: w, sz: d, y: 0, h: hh, c, ring, base: true, shopX: a === nx - 1, shopZ: b === nz - 1, tower });
        const part = (px: number, pz: number, sx: number, sz: number, y: number, hh: number, col = c) => out.push({ x: px, z: pz, sx, sz, y, h: hh, c: col, ring, base: false });
        const shapes = tower ? ['box', 'tiers', 'box'] : ['box', 'podium', 'twin', 'crown', 'ell', 'wing', 'stack', 'tiers', 'box', 'crown'];
        const shape = tower ? shapes[towerTurn++ % shapes.length] : shapes[(shapeTurn++ * 3) % shapes.length];
        if (shape === 'tiers') { // escalonado, como bolo de noiva
          const h1 = floors(h * 0.6);
          main(h1);
          const h2 = floors(h * 0.32);
          part(x, z, w * 0.74, d * 0.74, h1, h2);
          if (!tower && h > 18) part(x, z, w * 0.46, d * 0.46, h1 + h2, floors(h * 0.2), c2);
        } else if (shape === 'podium') { // base larga e baixa com torre esguia deslocada
          const hp = floors(Math.min(h * 0.3, 9.6));
          main(hp);
          part(x + w * 0.14, z - d * 0.12, w * 0.54, d * 0.58, hp, floors(h - hp), c2);
        } else if (shape === 'twin') { // duas torres de alturas diferentes sobre a mesma base
          const hp = FLOOR_H * 2;
          main(hp);
          part(x - w * 0.27, z, w * 0.36, d * 0.72, hp, floors(h - hp));
          part(x + w * 0.27, z, w * 0.36, d * 0.72, hp, floors((h - hp) * 0.72), c2);
        } else if (shape === 'ell') { // bloco baixo com torre num canto
          const hl = floors(h * 0.42);
          main(hl);
          part(x - w * 0.24, z - d * 0.2, w * 0.5, d * 0.58, hl, floors(h * 0.58));
        } else if (shape === 'wing') { // torre com uma ala lateral mais baixa
          const hw = floors(h * 0.5);
          main(hw);
          part(x + w * 0.2, z, w * 0.58, d * 0.96, hw, floors(h * 0.5), c2);
        } else if (shape === 'stack') { // caixas empilhadas e desencontradas
          const h1 = floors(h * 0.4);
          main(h1);
          const h2 = floors(h * 0.32);
          part(x - w * 0.1, z + d * 0.08, w * 0.78, d * 0.8, h1, h2, c2);
          part(x + w * 0.1, z - d * 0.08, w * 0.62, d * 0.64, h1 + h2, floors(h * 0.28));
        } else if (shape === 'crown') { // cornija saliente, cobertura recuada e pináculo
          main(h);
          part(x, z, w * 1.07, d * 1.07, h, 0.6, c2);
          part(x, z, w * 0.52, d * 0.52, h + 0.6, FLOOR_H, c2);
          if (h > 14) part(x, z, 0.5, 0.5, h + 0.6 + FLOOR_H, 5 + hr * 6, '#9c9ea1');
        } else {
          main(h);
          if (!tower) part(x + w * 0.18, z - d * 0.15, Math.min(3, w * 0.35), Math.min(2.4, d * 0.3), h, 1.2, '#18191b');
        }
      }
    }
    return out;
}

function Skyline({ list, shared }: { list: Block[]; shared: Shared }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => shader(shared, FRAG_BUILDING, {
    uTint: { value: new THREE.Color(1, 1, 1) }, uLit: { value: 0.36 }, uGlow: { value: 0.9 }, uStyle: { value: -1 },
  }), [shared]);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    list.forEach((b, i) => {
      o.position.set(b.x, GROUND_Y + b.y, b.z);
      o.scale.set(b.sx, b.h, b.sz);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      // pequena variação por instância: também serve de semente das janelas no shader
      mesh.setColorAt(i, c.set(b.c).offsetHSL(0, 0, (((i * 37) % 17) - 8) / 500));
    });
    mesh.count = list.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [list]);

  return <instancedMesh key={list.length} ref={ref} args={[BASE_BOX, material, list.length]} frustumCulled={false} />;
}

// ---------- Trânsito ----------
export const PAINT = ['#e5e7eb', '#cbd5e1', '#111827', '#1f2937', '#b91c1c', '#1d4ed8', '#0f766e', '#52525b', '#9a3412', '#64748b'];
interface CarType { len: number; wid: number; bodyH: number; cabLen: number; cabH: number; cabOff: number; wheel: number; axle: number }
export type CarKind = 'sedan' | 'suv' | 'van' | 'bus' | 'taxi';
export const CAR_TYPES: Record<CarKind, CarType> = {
  sedan: { len: 4.3, wid: 1.8, bodyH: 0.62, cabLen: 2.3, cabH: 0.52, cabOff: -0.2, wheel: 0.68, axle: 1.35 },
  taxi: { len: 4.3, wid: 1.8, bodyH: 0.62, cabLen: 2.3, cabH: 0.52, cabOff: -0.2, wheel: 0.68, axle: 1.35 },
  suv: { len: 4.6, wid: 1.95, bodyH: 0.85, cabLen: 3.0, cabH: 0.62, cabOff: -0.35, wheel: 0.8, axle: 1.45 },
  van: { len: 5.2, wid: 2.0, bodyH: 1.1, cabLen: 4.6, cabH: 0.8, cabOff: -0.15, wheel: 0.76, axle: 1.7 },
  bus: { len: 10, wid: 2.5, bodyH: 1.35, cabLen: 9.5, cabH: 0.95, cabOff: 0, wheel: 0.95, axle: 3.3 },
};
export const PARTS = 16;

/** Peças de um carro. `put(k, deslocamento no sentido, altura da base, comprimento, altura, largura)`. */
export function carParts(c: CarType, kind: string, put: (k: number, off: number, y: number, len: number, h: number, wid: number) => void): void {
  const floor = c.wheel * 0.42;
  put(0, 0, floor, c.len, c.bodyH, c.wid);
  put(1, c.cabOff, floor + c.bodyH, c.cabLen, c.cabH, c.wid * 0.9);
  put(2, c.cabOff, floor + c.bodyH + c.cabH, c.cabLen * 0.9, 0.07, c.wid * 0.84);
  put(3, c.axle, 0, c.wheel, c.wheel, c.wid + 0.08);
  put(4, -c.axle, 0, c.wheel, c.wheel, c.wid + 0.08);
  put(5, c.len / 2, floor + c.bodyH * 0.45, 0.08, 0.22, c.wid * 0.86);
  put(6, -c.len / 2, floor + c.bodyH * 0.5, 0.08, 0.2, c.wid * 0.86);
  put(7, 0, floor - 0.06, c.len + 0.16, 0.2, c.wid * 0.96);
  if (kind === 'taxi') put(8, c.cabOff, floor + c.bodyH + c.cabH + 0.07, 0.5, 0.2, 0.9);
  else if (kind === 'bus') put(8, 0, floor + c.bodyH + c.cabH + 0.07, c.len * 0.5, 0.22, c.wid * 0.5);
  else put(8, c.cabOff, floor + c.bodyH + c.cabH + 0.07, 0.01, 0.01, 0.01);
  // colunas entre os vidros, calotas, retrovisores, grade, friso lateral e placa
  put(9, c.cabOff + c.cabLen * 0.2, floor + c.bodyH, 0.12, c.cabH, c.wid * 0.92);
  put(10, c.cabOff - c.cabLen * 0.22, floor + c.bodyH, 0.12, c.cabH, c.wid * 0.92);
  put(11, c.axle, c.wheel * 0.25, c.wheel * 0.5, c.wheel * 0.5, c.wid + 0.12);
  put(12, -c.axle, c.wheel * 0.25, c.wheel * 0.5, c.wheel * 0.5, c.wid + 0.12);
  put(13, c.cabOff + c.cabLen * 0.44, floor + c.bodyH + 0.02, 0.16, 0.14, c.wid + 0.4);
  put(14, c.len / 2 + 0.01, floor + 0.05, 0.08, c.bodyH * 0.3, c.wid * 0.5);
  put(15, 0, floor + c.bodyH * 0.55, c.len * 0.62, 0.035, c.wid + 0.02);
}

/** Cores das peças de um carro, na mesma ordem de carParts. Faróis e lanternas passam de 1 para brilhar. */
export function carColors(color: string, kind: string, lightsOn: boolean, set: (k: number, c: THREE.Color) => void): void {
  const c = new THREE.Color();
  set(0, c.set(color));
  set(1, c.set('#16253d'));
  set(2, c.set(color).multiplyScalar(0.8));
  set(3, c.set('#07080c'));
  set(4, c.set('#07080c'));
  set(5, lightsOn ? c.setRGB(3.2, 3.0, 2.4) : c.set('#cbd5e1'));
  set(6, lightsOn ? c.setRGB(3.4, 0.25, 0.2) : c.set('#7f1d1d'));
  set(7, c.set(color).multiplyScalar(0.55));
  set(8, kind === 'taxi' ? c.setRGB(2.6, 2.3, 0.6) : c.set('#9ca3af'));
  set(9, c.set(color).multiplyScalar(0.9));
  set(10, c.set(color).multiplyScalar(0.9));
  set(11, c.set('#cbd5e1'));
  set(12, c.set('#cbd5e1'));
  set(13, c.set(color).multiplyScalar(0.7));
  set(14, c.set('#0b0f18'));
  set(15, c.set(color).multiplyScalar(0.45));
} // carroceria, vidros, teto, 2 eixos, faróis, lanternas, capô/detalhe, luz de teto

function Traffic({ m, shared, count }: { m: Metrics; shared: Shared; count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => shader(shared, FRAG_FLAT), [shared]);
  const cars = useMemo(() => {
    const rnd = rng(77);
    const reach = m.r1 + 8;
    return Array.from({ length: count }, (_, i) => {
      const alongX = i % 2 === 0; // metade em ruas leste-oeste, metade norte-sul
      const block = alongX ? m.bz : m.bx;
      const lines = Math.floor(reach / block);
      const line = (Math.floor(rnd() * (lines * 2)) - lines + 0.5) * block; // eixos das ruas ficam entre quarteirões
      const dir = rnd() < 0.5 ? 1 : -1;
      const k = rnd();
      const kind = k < 0.5 ? 'sedan' : k < 0.72 ? 'suv' : k < 0.84 ? 'taxi' : k < 0.95 ? 'van' : 'bus';
      const color = kind === 'taxi' ? '#eab308' : kind === 'bus' ? ['#2563eb', '#dc2626', '#16a34a'][Math.floor(rnd() * 3)] : PAINT[Math.floor(rnd() * PAINT.length)];
      return { alongX, line, dir, lane: dir * 1.95, speed: (kind === 'bus' ? 5 : 7) + rnd() * 6, phase: rnd() * reach * 2, reach, kind, color, t: CAR_TYPES[kind as keyof typeof CAR_TYPES] };
    });
  }, [count, m.bx, m.bz, m.r1]);

  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    cars.forEach((car, i) => carColors(car.color, car.kind, true, (k, c) => mesh.setColorAt(i * PARTS + k, c)));
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [cars]);

  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    cars.forEach((car, i) => {
      const s = ((((t * car.speed + car.phase) % (car.reach * 2)) + car.reach * 2) % (car.reach * 2) - car.reach) * car.dir;
      // mão de direção: cada sentido usa a sua metade da rua
      const x = car.alongX ? m.cx + s : m.cx + car.line - car.lane;
      const z = car.alongX ? m.cz + car.line + car.lane : m.cz + s;
      const fx = car.alongX ? car.dir : 0;
      const fz = car.alongX ? 0 : car.dir;
      const c = car.t;
      // peça alinhada ao eixo da rua: comprimento ao longo do sentido, largura atravessada
      const part = (k: number, off: number, y: number, len: number, h: number, wid: number) => {
        o.position.set(x + fx * off, GROUND_Y + y, z + fz * off);
        if (car.alongX) o.scale.set(len, h, wid); else o.scale.set(wid, h, len);
        o.updateMatrix();
        mesh.setMatrixAt(i * PARTS + k, o.matrix);
      };
      carParts(c, car.kind, part);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh key={count} ref={ref} args={[BASE_BOX, material, count * PARTS]} frustumCulled={false} />;
}

/** Corpo da torre abaixo do escritório, letreiros e a caixa de vidro (laterais e teto) do nosso andar. */
function Tower({ m, shared, brand }: { m: Metrics; shared: Shared; brand: Brand }) {
  const material = useMemo(() => shader(shared, FRAG_BUILDING, {
    uTint: { value: new THREE.Color('#1d1f24') }, uLit: { value: 0.5 }, uGlow: { value: 0.95 }, uStyle: { value: 0 },
  }), [shared]);
  const name = brand.companyName.toUpperCase();
  const top = -SLAB;
  const corners: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  const beams = Math.max(1, Math.round(m.tw / 9));
  const glass = (
    <meshBasicMaterial color={brand.secondary} transparent opacity={0.055} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
  );
  const noHit = () => null;
  return (
    <group position={[m.cx, 0, m.cz]}>
      <mesh geometry={BASE_BOX} material={material} position={[0, GROUND_Y, 0]} scale={[m.tw, TOWER_H, m.td]} />
      {/* embasamento, marquise e arestas de neon */}
      <Box c="#0c0d10" p={[0, GROUND_Y + 0.5, 0]} s={[m.tw + 2.4, 1, m.td + 2.4]} shadow={false} />
      <Box c="#16181c" p={[0, GROUND_Y + FLOOR_H + 0.1, 0]} s={[m.tw + 1.6, 0.2, m.td + 1.6]} shadow={false} />
      {corners.map(([sx, sz]) => (
        <Box key={`${sx}${sz}`} c={brand.primary} p={[sx * (m.tw / 2 + 0.03), GROUND_Y + TOWER_H / 2 + 0.6, sz * (m.td / 2 + 0.03)]} s={[0.14, TOWER_H - 1.2, 0.14]} emissive={1.5} shadow={false} />
      ))}
      <Box c={brand.secondary} p={[0, top - FLOOR_H, 0]} s={[m.tw + 0.1, 0.08, m.td + 0.1]} emissive={1.4} shadow={false} />
      {/* letreiros nas quatro faces */}
      <TextPlane text={name} color={brand.primary} height={1.7} position={[0, top - 1.75, m.td / 2 + 0.06]} />
      <TextPlane text={name} color={brand.primary} height={1.7} position={[m.tw / 2 + 0.06, top - 1.75, 0]} rotation={[0, Math.PI / 2, 0]} />
      <TextPlane text={name} color={brand.primary} height={1.7} position={[0, top - 1.75, -m.td / 2 - 0.06]} rotation={[0, Math.PI, 0]} />
      <TextPlane text={name} color={brand.primary} height={1.7} position={[-m.tw / 2 - 0.06, top - 1.75, 0]} rotation={[0, -Math.PI / 2, 0]} />

      {/* caixa de vidro do nosso andar: teto e quatro laterais, transparentes para ver o movimento */}
      <mesh position={[0, ROOF_Y, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={noHit} renderOrder={3}>
        <planeGeometry args={[m.tw, m.td]} />
        {glass}
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[0, ROOF_Y / 2, s * m.td / 2]} raycast={noHit} renderOrder={3}>
            <planeGeometry args={[m.tw, ROOF_Y]} />
            {glass}
          </mesh>
          <mesh position={[s * m.tw / 2, ROOF_Y / 2, 0]} rotation={[0, Math.PI / 2, 0]} raycast={noHit} renderOrder={3}>
            <planeGeometry args={[m.td, ROOF_Y]} />
            {glass}
          </mesh>
          <Box c={brand.primary} p={[0, ROOF_Y, s * m.td / 2]} s={[m.tw, 0.07, 0.07]} emissive={1.3} shadow={false} />
          <Box c={brand.primary} p={[s * m.tw / 2, ROOF_Y, 0]} s={[0.07, 0.07, m.td]} emissive={1.3} shadow={false} />
        </group>
      ))}
      {Array.from({ length: beams - 1 }, (_, i) => (
        <Box key={i} c="#9fb4d8" p={[-m.tw / 2 + (m.tw / beams) * (i + 1), ROOF_Y, 0]} s={[0.04, 0.04, m.td]} opacity={0.35} shadow={false} />
      ))}
      <Box c="#9fb4d8" p={[0, ROOF_Y, 0]} s={[m.tw, 0.04, 0.04]} opacity={0.35} shadow={false} />
      {corners.map(([sx, sz]) => (
        <Box key={`p${sx}${sz}`} c="#9fb4d8" p={[sx * m.tw / 2, ROOF_Y / 2 - 0.1, sz * m.td / 2]} s={[0.09, ROOF_Y + 0.2, 0.09]} metal={0.6} rough={0.3} shadow={false} />
      ))}
    </group>
  );
}

export function City({ layout, brand, light, cityName }: { layout: Layout; brand: Brand; light: boolean; cityName: string }) {
  const { m, uniforms } = useCityUniforms(layout, brand);
  const ground = useMemo(() => shader(uniforms, FRAG_GROUND), [uniforms]);
  const size = (m.r1 + 20) * 2;
  const skyline = useMemo(() => makeSkyline(m), [m]);
  return (
    <group>
      <mesh position={[m.cx, GROUND_Y, m.cz]} rotation={[-Math.PI / 2, 0, 0]} material={ground}>
        <planeGeometry args={[size, size]} />
      </mesh>
      <Skyline list={skyline} shared={uniforms} />
      <StreetLife m={m} list={skyline} brand={brand} />
      <Parking m={m} shared={uniforms} />
      <StreetLamps m={m} shared={uniforms} />
      <Park m={m} shared={uniforms} cityName={cityName} />
      <Rooftops m={m} list={skyline} shared={uniforms} cityName={cityName} />
      <Traffic m={m} shared={uniforms} count={light ? 90 : 150} />
      <Pedestrians m={m} shared={uniforms} count={light ? 150 : 260} />
      <Tower m={m} shared={uniforms} brand={brand} />
    </group>
  );
}
