import { useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Appearance } from '../../../shared/types.ts';
import { Ball, Box, Cone, Cyl, GEO, mat } from './prims.tsx';

export type Anim = 'walk' | 'sit_work' | 'sit_idle' | 'sit_talk' | 'stand' | 'talk' | 'rest' | 'off';
export interface Pose { anim: Anim; phase: number }

export const DEFAULT_APPEARANCE: Appearance = {
  skin: '#e0ac69', hair: 'short', hairColor: '#2b1d14', top: '#d97706', bottom: '#1f2937',
  accessory: 'none', uniform: false, build: 'regular',
};

function Hair({ a }: { a: Appearance }) {
  const c = a.hairColor;
  if (a.hair === 'bald') return null;
  if (a.hair === 'cap') {
    return (
      <>
        <Cyl c={a.top} p={[0, 1.66, 0]} s={[0.43, 0.14, 0.43]} />
        <Box c={a.top} p={[0, 1.61, 0.24]} s={[0.3, 0.03, 0.2]} />
      </>
    );
  }
  return (
    <>
      <Ball c={c} p={[0, 1.57, -0.02]} s={[0.44, 0.34, 0.45]} />
      {a.hair === 'long' && <Box c={c} p={[0, 1.38, -0.15]} s={[0.4, 0.42, 0.14]} />}
      {a.hair === 'bun' && <Ball c={c} p={[0, 1.74, -0.12]} s={[0.2, 0.2, 0.2]} />}
      {a.hair === 'spiky' && [-0.12, 0, 0.12].map((x) => (
        <Cone key={x} c={c} p={[x, 1.76, 0]} s={[0.14, 0.2, 0.14]} r={[0, 0, -x * 2]} />
      ))}
    </>
  );
}

function Accessory({ a, accent }: { a: Appearance; accent: string }) {
  if (a.accessory === 'glasses') {
    return (
      <>
        <Box c="#0b0b10" p={[-0.08, 1.52, 0.19]} s={[0.11, 0.07, 0.02]} />
        <Box c="#0b0b10" p={[0.08, 1.52, 0.19]} s={[0.11, 0.07, 0.02]} />
        <Box c="#0b0b10" p={[0, 1.53, 0.19]} s={[0.06, 0.015, 0.02]} />
      </>
    );
  }
  if (a.accessory === 'headphones') {
    return (
      <>
        <Cyl c="#0b0b10" p={[-0.21, 1.5, 0]} s={[0.14, 0.06, 0.14]} r={[0, 0, Math.PI / 2]} />
        <Cyl c="#0b0b10" p={[0.21, 1.5, 0]} s={[0.14, 0.06, 0.14]} r={[0, 0, Math.PI / 2]} />
        <Box c="#0b0b10" p={[0, 1.72, 0]} s={[0.44, 0.035, 0.05]} />
        <Box c={accent} p={[0.245, 1.5, 0]} s={[0.01, 0.07, 0.07]} emissive={2} shadow={false} />
      </>
    );
  }
  if (a.accessory === 'badge') return <Box c={accent} p={[0.1, 1.18, 0.16]} s={[0.08, 0.1, 0.02]} emissive={1.6} shadow={false} />;
  return null;
}

const GREY: Appearance = { ...DEFAULT_APPEARANCE, skin: '#6c6f77', hairColor: '#3d3f44', top: '#424449', bottom: '#2b2a35' };

/**
 * Personagem procedural articulado. A animação lê `pose.current` a cada quadro,
 * então trocar de estado não re-renderiza o React.
 */
export function Character({ appearance, accent, pose, dim = false }: {
  appearance: Appearance; accent: string; pose: RefObject<Pose>; dim?: boolean;
}) {
  const a = dim ? { ...appearance, ...{ skin: GREY.skin, hairColor: GREY.hairColor, top: GREY.top, bottom: GREY.bottom } } : appearance;
  const top = !dim && a.uniform ? accent : a.top;
  const root = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const thighL = useRef<THREE.Group>(null);
  const thighR = useRef<THREE.Group>(null);
  const shinL = useRef<THREE.Group>(null);
  const shinR = useRef<THREE.Group>(null);

  useFrame(({ clock }, dt) => {
    const p = pose.current;
    if (!p || !root.current) return;
    const t = clock.elapsedTime + p.phase;
    const k = Math.min(1, dt * 10);
    const tgt = { y: 0, lean: 0, hx: 0, hy: 0, aL: 0, aR: 0, tL: 0, tR: 0, sL: 0, sR: 0 };
    const sit = () => { tgt.y = -0.3; tgt.tL = tgt.tR = -1.5; tgt.sL = tgt.sR = 1.5; };
    switch (p.anim) {
      case 'walk': {
        const s = Math.sin(t * 9);
        tgt.tL = s * 0.6; tgt.tR = -s * 0.6;
        tgt.sL = Math.max(0, -s) * 0.8; tgt.sR = Math.max(0, s) * 0.8;
        tgt.aL = -s * 0.5; tgt.aR = s * 0.5;
        tgt.y = Math.abs(Math.cos(t * 9)) * 0.04;
        break;
      }
      case 'sit_work':
        sit();
        tgt.lean = 0.08;
        tgt.aL = -1.05 + Math.sin(t * 14) * 0.05;
        tgt.aR = -1.05 + Math.sin(t * 17 + 1) * 0.05;
        tgt.hx = 0.08 + Math.sin(t * 0.7) * 0.03;
        break;
      case 'sit_talk':
        sit();
        tgt.aR = -0.8 + Math.sin(t * 4) * 0.35;
        tgt.aL = -0.3;
        tgt.hy = Math.sin(t * 1.3) * 0.3;
        tgt.hx = Math.sin(t * 3) * 0.06;
        break;
      case 'sit_idle':
        sit();
        tgt.lean = -0.06;
        tgt.aL = tgt.aR = -0.35;
        tgt.hy = Math.sin(t * 0.5) * 0.35;
        break;
      case 'rest':
        sit();
        tgt.lean = -0.22;
        tgt.aL = tgt.aR = -0.2;
        tgt.hx = -0.15 + Math.sin(t * 1.2) * 0.03;
        break;
      case 'talk':
        tgt.aR = -0.9 + Math.sin(t * 4) * 0.4;
        tgt.aL = Math.sin(t * 2.2) * 0.15;
        tgt.hy = Math.sin(t * 1.3) * 0.25;
        tgt.hx = Math.sin(t * 3) * 0.06;
        break;
      case 'off':
        sit();
        tgt.lean = 0.35;
        tgt.hx = 0.5;
        tgt.aL = tgt.aR = -0.9;
        break;
      default:
        tgt.aL = Math.sin(t * 1.4) * 0.05;
        tgt.aR = -Math.sin(t * 1.4) * 0.05;
        tgt.hy = Math.sin(t * 0.6) * 0.3;
        tgt.y = Math.sin(t * 1.8) * 0.008;
    }
    const L = (o: THREE.Object3D | null, axis: 'x' | 'y', v: number) => { if (o) o.rotation[axis] += (v - o.rotation[axis]) * k; };
    root.current.position.y += (tgt.y - root.current.position.y) * k;
    L(torso.current, 'x', tgt.lean);
    L(head.current, 'x', tgt.hx); L(head.current, 'y', tgt.hy);
    L(armL.current, 'x', tgt.aL); L(armR.current, 'x', tgt.aR);
    L(thighL.current, 'x', tgt.tL); L(thighR.current, 'x', tgt.tR);
    L(shinL.current, 'x', tgt.sL); L(shinR.current, 'x', tgt.sR);
  });

  const bw = a.build === 'slim' ? 0.88 : a.build === 'broad' ? 1.14 : 1;
  const leg = (side: number, th: RefObject<THREE.Group | null>, sh: RefObject<THREE.Group | null>) => (
    <group ref={th} position={[side * 0.1 * bw, 0.78, 0]}>
      <Box c={a.bottom} p={[0, -0.19, 0]} s={[0.15 * bw, 0.4, 0.17]} />
      <group ref={sh} position={[0, -0.38, 0]}>
        <Box c={a.bottom} p={[0, -0.18, 0]} s={[0.13 * bw, 0.36, 0.15]} />
        <Box c="#0e0d14" p={[0, -0.37, 0.04]} s={[0.15 * bw, 0.07, 0.26]} />
      </group>
    </group>
  );
  const arm = (side: number, ref: RefObject<THREE.Group | null>) => (
    <group ref={ref} position={[side * 0.25 * bw, 1.28, 0]}>
      <Box c={top} p={[0, -0.14, 0]} s={[0.11, 0.3, 0.13]} />
      <Box c={a.skin} p={[0, -0.4, 0]} s={[0.09, 0.24, 0.1]} />
    </group>
  );

  return (
    <group ref={root}>
      {leg(-1, thighL, shinL)}
      {leg(1, thighR, shinR)}
      <group ref={torso} position={[0, 0.78, 0]}>
        <group position={[0, -0.78, 0]}>
          <mesh geometry={GEO.capsule} material={mat(top)} position={[0, 1.06, 0]} scale={[0.4 * bw, 0.22, 0.26]} castShadow />
          <Box c={a.bottom} p={[0, 0.82, 0]} s={[0.36 * bw, 0.1, 0.22]} />
          <Cyl c={a.skin} p={[0, 1.36, 0]} s={[0.1, 0.08, 0.1]} />
          {arm(-1, armL)}
          {arm(1, armR)}
          <group ref={head} position={[0, 1.36, 0]}>
            <group position={[0, -1.36, 0]}>
              <Ball c={a.skin} p={[0, 1.52, 0]} s={[0.4, 0.42, 0.4]} />
              <Ball c="#161719" p={[-0.07, 1.53, 0.18]} s={[0.045, 0.055, 0.03]} shadow={false} />
              <Ball c="#161719" p={[0.07, 1.53, 0.18]} s={[0.045, 0.055, 0.03]} shadow={false} />
              <Hair a={{ ...a, top }} />
              <Accessory a={a} accent={accent} />
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
