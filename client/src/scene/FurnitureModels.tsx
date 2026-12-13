import { memo } from 'react';
import type { Brand, FurnitureType } from '../../../shared/types.ts';
import { Ball, Box, Cone, Cyl, Screen, TextPlane, type ScreenKind } from './prims.tsx';

const DARK = '#313236';
const MID = '#4c4f54';
const STEEL = '#7a8099';
const BLACK = '#0e0d14';
const WHITE = '#e9e4f5';
const WOOD = '#6b4b34';

/** Cadeira de escritório: base em estrela, pistão, assento, encosto com apoio lombar, braços e apoio de cabeça. */
function Chair({ z = 0, c = '#313336' }: { z?: number; c?: string }) {
  return (
    <group position={[0, 0, z]}>
      {[0, 1.05, 2.1].map((a) => (
        <Box key={a} c={BLACK} p={[0, 0.05, 0]} s={[0.56, 0.035, 0.06]} r={[0, a, 0]} />
      ))}
      <Cyl c={STEEL} p={[0, 0.24, 0]} s={[0.06, 0.36, 0.06]} metal={0.7} rough={0.3} />
      <Box c={BLACK} p={[0, 0.43, 0]} s={[0.3, 0.04, 0.3]} />
      <Box c={c} p={[0, 0.49, 0]} s={[0.5, 0.09, 0.5]} rough={0.9} />
      <Box c={c} p={[0, 0.86, 0.25]} s={[0.46, 0.56, 0.07]} rough={0.9} />
      <Box c={BLACK} p={[0, 0.6, 0.27]} s={[0.08, 0.24, 0.04]} />
      <Box c={c} p={[0, 1.22, 0.25]} s={[0.26, 0.13, 0.07]} rough={0.9} />
      <Box c={BLACK} p={[-0.28, 0.68, 0.04]} s={[0.05, 0.04, 0.3]} />
      <Box c={BLACK} p={[0.28, 0.68, 0.04]} s={[0.05, 0.04, 0.3]} />
      <Box c={BLACK} p={[-0.28, 0.58, 0.12]} s={[0.04, 0.2, 0.04]} />
      <Box c={BLACK} p={[0.28, 0.58, 0.12]} s={[0.04, 0.2, 0.04]} />
    </group>
  );
}

/** Monitor com moldura, pé articulado e conteúdo na tela. */
function Monitor({ x = 0, w = 0.7, glow, alt, kind = 'code', seed = 0, tilt = 0 }: { x?: number; w?: number; glow: string; alt: string; kind?: ScreenKind; seed?: number; tilt?: number }) {
  return (
    <group position={[x, 0.79, -0.2]} rotation={[0, tilt, 0]}>
      <Box c={BLACK} p={[0, 0.012, 0.02]} s={[0.26, 0.02, 0.18]} metal={0.5} rough={0.4} />
      <Box c={BLACK} p={[0, 0.13, -0.01]} s={[0.045, 0.24, 0.035]} metal={0.5} rough={0.4} />
      <Box c={BLACK} p={[0, 0.44, 0]} s={[w, 0.44, 0.035]} rough={0.5} />
      <Screen kind={kind} color={glow} alt={alt} seed={seed} p={[0, 0.445, 0.019]} s={[w - 0.04, 0.39]} />
      <Box c={glow} p={[0, 0.235, 0.019]} s={[0.05, 0.008, 0.002]} emissive={2} shadow={false} />
    </group>
  );
}

/** Mesa: tampo com borda, pés em quadro, painel frontal, gaveteiro, passa-fios e gabinete. */
function DeskBase({ w = 1.8, neon }: { w?: number; neon: string }) {
  return (
    <>
      <Box c={MID} p={[0, 0.75, 0]} s={[w, 0.05, 0.82]} rough={0.35} />
      <Box c={DARK} p={[0, 0.715, 0]} s={[w - 0.08, 0.025, 0.74]} />
      <Box c={neon} p={[0, 0.735, 0.412]} s={[w, 0.018, 0.012]} emissive={2} shadow={false} />
      {[-1, 1].map((s) => (
        <group key={s}>
          <Box c={STEEL} p={[s * (w / 2 - 0.07), 0.36, 0]} s={[0.05, 0.7, 0.05]} metal={0.6} rough={0.35} />
          <Box c={STEEL} p={[s * (w / 2 - 0.07), 0.025, 0]} s={[0.07, 0.05, 0.7]} metal={0.6} rough={0.35} />
        </group>
      ))}
      <Box c={DARK} p={[0, 0.5, -0.37]} s={[w - 0.2, 0.36, 0.025]} />
      {/* gaveteiro */}
      <Box c={DARK} p={[w / 2 - 0.3, 0.33, 0.02]} s={[0.36, 0.6, 0.6]} />
      {[0.52, 0.34, 0.16].map((y) => (
        <group key={y}>
          <Box c={MID} p={[w / 2 - 0.3, y, 0.325]} s={[0.32, 0.15, 0.012]} />
          <Box c={STEEL} p={[w / 2 - 0.3, y + 0.03, 0.335]} s={[0.12, 0.015, 0.012]} metal={0.7} />
        </group>
      ))}
      {/* gabinete do computador */}
      <Box c={BLACK} p={[-w / 2 + 0.26, 0.24, -0.1]} s={[0.2, 0.44, 0.42]} metal={0.3} rough={0.5} />
      <Box c={neon} p={[-w / 2 + 0.26, 0.4, 0.112]} s={[0.12, 0.012, 0.004]} emissive={2.2} shadow={false} />
      <Ball c="#34d399" p={[-w / 2 + 0.26, 0.34, 0.112]} s={[0.022, 0.022, 0.01]} emissive={3} shadow={false} />
    </>
  );
}

/** Teclado, mouse sobre mousepad, caneca e bloco de notas. */
function DeskItems({ neon, mug = '#e9e4f5' }: { neon: string; mug?: string }) {
  return (
    <>
      <Box c={BLACK} p={[0, 0.782, 0.16]} s={[0.46, 0.014, 0.15]} />
      <Box c="#414348" p={[0, 0.791, 0.16]} s={[0.42, 0.006, 0.11]} />
      <Box c={neon} p={[0, 0.79, 0.085]} s={[0.44, 0.004, 0.006]} emissive={1.6} shadow={false} />
      <Box c="#18181a" p={[0.4, 0.778, 0.17]} s={[0.24, 0.006, 0.2]} />
      <Box c={BLACK} p={[0.4, 0.795, 0.17]} s={[0.06, 0.028, 0.1]} />
      <Cyl c={mug} p={[0.68, 0.83, 0.02]} s={[0.075, 0.1, 0.075]} />
      <Cyl c="#3b2416" p={[0.68, 0.879, 0.02]} s={[0.06, 0.006, 0.06]} />
      <Box c={mug} p={[0.735, 0.83, 0.02]} s={[0.03, 0.05, 0.016]} />
      <Box c="#fde68a" p={[-0.56, 0.785, 0.2]} s={[0.16, 0.012, 0.2]} r={[0, 0.25, 0]} />
      <Box c="#ef4444" p={[-0.5, 0.796, 0.22]} s={[0.012, 0.01, 0.15]} r={[0, 0.6, 0]} />
    </>
  );
}

function Plant() {
  return (
    <>
      <Cyl c="#3f4146" p={[0, 0.2, 0]} s={[0.42, 0.4, 0.42]} rough={0.5} />
      <Cyl c="#52545a" p={[0, 0.41, 0]} s={[0.46, 0.04, 0.46]} rough={0.5} />
      <Cyl c="#2a1c14" p={[0, 0.425, 0]} s={[0.38, 0.02, 0.38]} />
      <Cyl c="#3f2c1c" p={[0, 0.62, 0]} s={[0.05, 0.4, 0.05]} />
      <Cone c="#1f7a4d" p={[0, 1.02, 0]} s={[0.42, 0.9, 0.42]} />
      {[0, 1.26, 2.51, 3.77, 5.03].map((a, i) => (
        <Cone key={a} c={['#26925c', '#1a6841', '#2fa86a'][i % 3]} p={[Math.sin(a) * 0.17, 0.82 + (i % 2) * 0.1, Math.cos(a) * 0.17]}
          s={[0.26, 0.66, 0.26]} r={[Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5]} />
      ))}
    </>
  );
}

/** Rack: porta com moldura, servidores empilhados, luzes de estado e ventilação. */
function ServerRack({ neon, alt }: { neon: string; alt: string }) {
  const rows = [0.24, 0.42, 0.6, 0.78, 0.96, 1.14, 1.32, 1.5, 1.68];
  return (
    <group>
      <Box c={BLACK} p={[0, 0.96, 0]} s={[0.8, 1.92, 0.72]} metal={0.4} rough={0.4} />
      <Box c="#1b1a26" p={[0, 0.96, 0.355]} s={[0.7, 1.74, 0.02]} />
      {rows.map((y, i) => (
        <group key={y}>
          <Box c="#262536" p={[0, y, 0.368]} s={[0.64, 0.13, 0.012]} metal={0.5} rough={0.4} />
          <Box c={i % 3 === 0 ? alt : neon} p={[-0.2, y + 0.02, 0.376]} s={[0.16, 0.018, 0.004]} emissive={2.4} shadow={false} />
          <Ball c={i % 4 === 1 ? '#fbbf24' : '#34d399'} p={[0.22, y, 0.376]} s={[0.026, 0.026, 0.01]} emissive={3} shadow={false} />
          <Ball c="#34d399" p={[0.27, y, 0.376]} s={[0.026, 0.026, 0.01]} emissive={3} shadow={false} />
        </group>
      ))}
      <Box c={alt} p={[0, 1.93, 0]} s={[0.8, 0.02, 0.72]} emissive={1.4} shadow={false} />
      <Box c={STEEL} p={[0.33, 0.96, 0.372]} s={[0.02, 0.3, 0.02]} metal={0.7} />
      <Box c="#07060b" p={[0, 0.06, 0.365]} s={[0.64, 0.08, 0.01]} />
    </group>
  );
}

interface Props { type: FurnitureType; brand: Brand; color?: string }

/** Modelos procedurais leves. Frente do móvel = +Z local. */
export const FurnitureModel = memo(function FurnitureModel({ type, brand, color }: Props) {
  const neon = color || brand.primary;
  const alt = brand.secondary;
  switch (type) {
    case 'desk':
      return (
        <group>
          <DeskBase neon={neon} />
          <Monitor x={-0.2} w={0.66} glow={neon} alt={alt} kind="code" tilt={0.12} />
          <Monitor x={0.48} w={0.5} glow={alt} alt={neon} kind="terminal" seed={2} tilt={-0.3} />
          <DeskItems neon={neon} />
          <Chair z={0.85} />
        </group>
      );
    case 'editing_station':
      return (
        <group>
          <DeskBase neon={alt} />
          <Monitor x={-0.42} w={0.74} glow={alt} alt={neon} kind="dash" tilt={0.18} />
          <Monitor x={0.42} w={0.74} glow={neon} alt={alt} kind="chart" seed={3} tilt={-0.18} />
          <DeskItems neon={alt} mug="#fbbf24" />
          <Box c={BLACK} p={[-0.84, 0.93, -0.22]} s={[0.12, 0.28, 0.12]} />
          <Cyl c="#222326" p={[-0.84, 0.95, -0.155]} s={[0.08, 0.01, 0.08]} r={[Math.PI / 2, 0, 0]} />
          <Chair z={0.85} />
        </group>
      );
    case 'reception_desk':
      return (
        <group>
          <Box c={MID} p={[0, 0.5, 0]} s={[3, 1, 0.7]} rough={0.35} />
          <Box c={DARK} p={[0, 1.03, 0.05]} s={[3.1, 0.06, 0.9]} rough={0.3} />
          <Box c="#18181a" p={[0, 0.5, 0.352]} s={[2.86, 0.84, 0.01]} />
          {[-1.05, -0.35, 0.35, 1.05].map((x) => (
            <Box key={x} c={MID} p={[x, 0.5, 0.36]} s={[0.6, 0.78, 0.012]} rough={0.4} />
          ))}
          <Box c={neon} p={[0, 0.93, 0.366]} s={[2.86, 0.03, 0.01]} emissive={2.4} shadow={false} />
          <Box c={neon} p={[0, 0.07, 0.366]} s={[2.86, 0.03, 0.01]} emissive={2.4} shadow={false} />
          <TextPlane text={brand.companyName.toUpperCase()} color={neon} height={0.26} position={[0, 0.52, 0.375]} />
          <group position={[0.6, 0.28, 0.1]} rotation={[0, Math.PI, 0]}><Monitor w={0.6} glow={neon} alt={alt} kind="menu" /></group>
          <Box c={BLACK} p={[-0.7, 1.07, -0.05]} s={[0.3, 0.02, 0.22]} />
          <Cyl c={STEEL} p={[-1.2, 1.1, 0.15]} s={[0.1, 0.06, 0.1]} metal={0.8} rough={0.2} />
          <Ball c={STEEL} p={[-1.2, 1.14, 0.15]} s={[0.03, 0.03, 0.03]} metal={0.8} />
          <Cyl c="#3f4146" p={[1.3, 1.13, 0.2]} s={[0.14, 0.14, 0.14]} />
          <Cone c="#26925c" p={[1.3, 1.36, 0.2]} s={[0.2, 0.36, 0.2]} />
          <group rotation={[0, Math.PI, 0]}><Chair z={0.85} /></group>
        </group>
      );
    case 'chair':
      return <group rotation={[0, Math.PI, 0]}><Chair c="#404246" /></group>;
    case 'sofa':
      return (
        <group>
          <Box c="#28292c" p={[0, 0.2, 0.05]} s={[1.9, 0.22, 0.8]} />
          {[-0.43, 0.43].map((x) => (
            <group key={x}>
              <Box c="#414348" p={[x, 0.41, 0.1]} s={[0.82, 0.16, 0.66]} rough={0.95} />
              <Box c="#3b3c41" p={[x, 0.7, -0.24]} s={[0.82, 0.44, 0.16]} r={[-0.12, 0, 0]} rough={0.95} />
            </group>
          ))}
          <Box c="#303135" p={[0, 0.56, -0.36]} s={[1.9, 0.72, 0.12]} />
          <Box c="#303135" p={[-0.9, 0.44, 0.05]} s={[0.16, 0.5, 0.8]} />
          <Box c="#303135" p={[0.9, 0.44, 0.05]} s={[0.16, 0.5, 0.8]} />
          <Box c={alt} p={[-0.55, 0.6, 0.02]} s={[0.3, 0.3, 0.1]} r={[-0.35, 0.3, 0]} rough={0.95} />
          {[[-0.86, 0.38], [0.86, 0.38], [-0.86, -0.3], [0.86, -0.3]].map(([x, z]) => (
            <Cyl key={`${x}${z}`} c={STEEL} p={[x, 0.045, z]} s={[0.05, 0.09, 0.05]} metal={0.7} />
          ))}
          <Box c={neon} p={[0, 0.085, 0.455]} s={[1.8, 0.02, 0.012]} emissive={2} shadow={false} />
        </group>
      );
    case 'bed_pod':
      return (
        <group>
          <Box c={MID} p={[0, 0.2, 0]} s={[0.9, 0.4, 1.9]} />
          <Box c="#54575d" p={[0, 0.43, 0.05]} s={[0.78, 0.08, 1.6]} rough={0.95} />
          <Box c={alt} p={[0, 0.49, 0.35]} s={[0.76, 0.05, 0.95]} rough={0.95} />
          <Box c={WHITE} p={[0, 0.51, -0.68]} s={[0.5, 0.09, 0.28]} rough={0.95} />
          <Box c={DARK} p={[0, 0.82, -0.93]} s={[0.94, 0.9, 0.06]} />
          <Box c={DARK} p={[-0.45, 0.82, -0.55]} s={[0.04, 0.9, 0.8]} opacity={0.5} />
          <Box c={DARK} p={[0.45, 0.82, -0.55]} s={[0.04, 0.9, 0.8]} opacity={0.5} />
          <Box c={alt} p={[0, 1.28, -0.55]} s={[0.94, 0.03, 0.8]} opacity={0.3} />
          <Box c={neon} p={[0, 1.2, -0.895]} s={[0.6, 0.03, 0.01]} emissive={2} shadow={false} />
          <Box c={alt} p={[0, 0.03, 0]} s={[0.96, 0.02, 1.96]} emissive={1.6} shadow={false} />
        </group>
      );
    case 'meeting_table':
      return (
        <group>
          <Box c={MID} p={[0, 0.75, 0]} s={[3.8, 0.06, 1.4]} rough={0.3} />
          <Box c={DARK} p={[0, 0.71, 0]} s={[3.6, 0.03, 1.24]} />
          <Box c={neon} p={[0, 0.782, 0]} s={[3.2, 0.006, 0.05]} emissive={2.2} shadow={false} />
          {[-1.3, 1.3].map((x) => (
            <group key={x}>
              <Box c={DARK} p={[x, 0.37, 0]} s={[0.12, 0.68, 0.7]} />
              <Box c={STEEL} p={[x, 0.025, 0]} s={[0.2, 0.05, 1]} metal={0.6} />
            </group>
          ))}
          <Box c={BLACK} p={[0, 0.8, 0]} s={[0.34, 0.03, 0.22]} />
          <Cyl c={BLACK} p={[0, 0.83, 0]} s={[0.12, 0.03, 0.12]} />
          {[-1.3, 0, 1.3].map((x, i) => (
            <group key={x} position={[x, 0, 0]}>
              {/* notebook aberto de um lado, bloco e copo do outro */}
              <Box c="#9ca3af" p={[0, 0.79, 0.4]} s={[0.34, 0.016, 0.24]} metal={0.6} rough={0.3} />
              <Box c="#9ca3af" p={[0, 0.9, 0.275]} s={[0.34, 0.22, 0.012]} r={[-0.25, 0, 0]} metal={0.6} rough={0.3} />
              <Screen kind={i === 1 ? 'chart' : 'code'} color={neon} alt={alt} seed={i} p={[0, 0.902, 0.284]} s={[0.31, 0.19]} r={[-0.25, 0, 0]} />
              <Box c={WHITE} p={[0.05, 0.785, -0.42]} s={[0.2, 0.01, 0.27]} r={[0, 0.2, 0]} />
              <Cyl c="#9fd3ff" p={[-0.3, 0.84, -0.38]} s={[0.06, 0.12, 0.06]} opacity={0.5} />
              <Chair z={1.35} />
              <group rotation={[0, Math.PI, 0]}><Chair z={1.35} /></group>
            </group>
          ))}
        </group>
      );
    case 'table':
      return (
        <group>
          <Cyl c={WOOD} p={[0, 0.74, 0]} s={[1, 0.05, 1]} rough={0.35} />
          <Cyl c={DARK} p={[0, 0.71, 0]} s={[0.9, 0.02, 0.9]} />
          <Cyl c={STEEL} p={[0, 0.37, 0]} s={[0.1, 0.72, 0.1]} metal={0.6} />
          <Cyl c={STEEL} p={[0, 0.03, 0]} s={[0.56, 0.05, 0.56]} metal={0.6} />
          <Cyl c={WHITE} p={[0.18, 0.81, 0.1]} s={[0.08, 0.1, 0.08]} />
          <Cyl c={WHITE} p={[-0.2, 0.775, -0.1]} s={[0.22, 0.012, 0.22]} />
          <Cyl c="#d97706" p={[-0.2, 0.795, -0.1]} s={[0.13, 0.04, 0.13]} />
          <Box c="#1f2937" p={[0.05, 0.775, -0.28]} s={[0.1, 0.012, 0.18]} r={[0, 0.5, 0]} />
        </group>
      );
    case 'plant':
      return <Plant />;
    case 'coffee_machine':
      return (
        <group>
          <Box c={MID} p={[0, 0.45, 0]} s={[1.9, 0.9, 0.7]} />
          {[-0.47, 0.47].map((x) => (
            <group key={x}>
              <Box c={DARK} p={[x, 0.45, 0.355]} s={[0.86, 0.76, 0.012]} />
              <Box c={STEEL} p={[x + (x < 0 ? 0.34 : -0.34), 0.5, 0.368]} s={[0.02, 0.2, 0.02]} metal={0.7} />
            </group>
          ))}
          <Box c={DARK} p={[0, 0.92, 0]} s={[1.96, 0.05, 0.76]} rough={0.3} />
          {/* máquina de espresso */}
          <Box c="#101018" p={[-0.45, 1.25, -0.05]} s={[0.56, 0.6, 0.46]} metal={0.5} rough={0.3} />
          <Box c={STEEL} p={[-0.45, 1.56, -0.05]} s={[0.58, 0.03, 0.48]} metal={0.8} rough={0.2} />
          <Box c="#fbbf24" p={[-0.45, 1.42, 0.183]} s={[0.3, 0.07, 0.006]} emissive={2} shadow={false} />
          <Cyl c={STEEL} p={[-0.56, 1.2, 0.2]} s={[0.035, 0.1, 0.035]} metal={0.8} />
          <Cyl c={STEEL} p={[-0.34, 1.2, 0.2]} s={[0.035, 0.1, 0.035]} metal={0.8} />
          <Box c={STEEL} p={[-0.45, 0.965, 0.2]} s={[0.4, 0.03, 0.16]} metal={0.8} />
          <Cyl c={WHITE} p={[-0.45, 1.03, 0.2]} s={[0.08, 0.09, 0.08]} />
          {/* chaleira, copos e pote */}
          <Cyl c="#9ca3af" p={[0.75, 1.07, -0.1]} s={[0.18, 0.24, 0.18]} metal={0.7} rough={0.25} />
          <Cone c="#222326" p={[0.75, 1.22, -0.1]} s={[0.16, 0.08, 0.16]} />
          {[[0.25, 0.1], [0.43, 0.06], [0.34, -0.12]].map(([x, z]) => (
            <Cyl key={x} c={WHITE} p={[x, 1.0, z]} s={[0.085, 0.11, 0.085]} />
          ))}
          <Cyl c="#b45309" p={[0.1, 1.03, -0.18]} s={[0.12, 0.16, 0.12]} opacity={0.75} />
        </group>
      );
    case 'vending':
      return (
        <group>
          <Box c="#222325" p={[0, 0.95, 0]} s={[0.9, 1.9, 0.75]} />
          <Box c="#0d0e0f" p={[-0.1, 1.15, 0.378]} s={[0.6, 1.16, 0.006]} />
          <Screen kind="menu" color={neon} alt={alt} p={[-0.1, 1.15, 0.383]} s={[0.55, 1.1]} />
          {[0.9, 1.17, 1.44].map((y) => <Box key={y} c={STEEL} p={[-0.1, y, 0.386]} s={[0.56, 0.012, 0.006]} metal={0.7} />)}
          <Box c="#18181a" p={[0.32, 1.2, 0.378]} s={[0.14, 0.5, 0.008]} />
          <Box c={neon} p={[0.32, 1.34, 0.384]} s={[0.1, 0.1, 0.004]} emissive={2} shadow={false} />
          {[1.2, 1.14, 1.08].map((y) => <Box key={y} c={WHITE} p={[0.32, y, 0.384]} s={[0.08, 0.03, 0.004]} />)}
          <Box c="#07060b" p={[-0.1, 0.3, 0.38]} s={[0.55, 0.2, 0.01]} />
          <Box c={alt} p={[0, 1.88, 0.378]} s={[0.84, 0.05, 0.006]} emissive={1.6} shadow={false} />
        </group>
      );
    case 'server_rack':
      return <ServerRack neon={neon} alt={alt} />;
    case 'camera':
      return (
        <group>
          {[0, 2.1, 4.2].map((a) => (
            <Cyl key={a} c={STEEL} p={[Math.sin(a) * 0.2, 0.6, Math.cos(a) * 0.2]} s={[0.04, 1.25, 0.04]} r={[Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3]} metal={0.6} />
          ))}
          <Cyl c={BLACK} p={[0, 1.2, 0]} s={[0.12, 0.06, 0.12]} />
          <Box c="#101018" p={[0, 1.36, 0]} s={[0.3, 0.26, 0.5]} />
          <Box c="#222326" p={[0, 1.52, -0.05]} s={[0.1, 0.06, 0.3]} />
          <Cyl c="#07060b" p={[0, 1.36, 0.32]} s={[0.2, 0.18, 0.2]} r={[Math.PI / 2, 0, 0]} />
          <Cyl c="#3b82f6" p={[0, 1.36, 0.412]} s={[0.14, 0.004, 0.14]} r={[Math.PI / 2, 0, 0]} metal={0.9} rough={0.1} />
          <Screen kind="dash" color={neon} alt={alt} p={[0.153, 1.36, -0.05]} s={[0.26, 0.18]} r={[0, Math.PI / 2, 0]} />
          <Ball c="#ef4444" p={[0.1, 1.52, 0.2]} s={[0.05, 0.05, 0.05]} emissive={3} shadow={false} />
        </group>
      );
    case 'tv':
      return (
        <group>
          <Box c="#07060b" p={[0, 1.65, 0]} s={[2.4, 1.2, 0.07]} />
          <Screen kind="dash" color={neon} alt={alt} seed={1} p={[0, 1.65, 0.037]} s={[2.3, 1.1]} />
          <Box c="#0b1020" p={[0, 2.12, 0.04]} s={[2.3, 0.16, 0.004]} />
          <TextPlane text={brand.companyName.toUpperCase()} color="#ffffff" height={0.13} position={[0, 2.12, 0.046]} />
          <Box c={alt} p={[0, 1.04, 0.02]} s={[2.4, 0.02, 0.05]} emissive={1.6} shadow={false} />
          <Box c={BLACK} p={[0, 1.65, -0.05]} s={[0.5, 0.3, 0.04]} />
        </group>
      );
    case 'bookshelf':
      return (
        <group>
          <Box c={MID} p={[0, 0.95, -0.02]} s={[1.8, 1.9, 0.36]} />
          {[0.4, 0.85, 1.3, 1.7].map((y, i) => (
            <group key={y}>
              <Box c="#101011" p={[0, y, 0.165]} s={[1.64, 0.36, 0.03]} />
              <Box c={DARK} p={[0, y - 0.19, 0.19]} s={[1.7, 0.025, 0.1]} />
              {[-0.7, -0.56, -0.44, -0.3, -0.14, 0, 0.12, 0.3, 0.44, 0.6].map((x, j) => (
                (i + j) % 7 === 3 ? null
                  : <Box key={x} c={['#d97706', '#22d3ee', '#f472b6', '#fbbf24', '#34d399', '#e5e7eb', '#ef4444'][(i * 3 + j) % 7]}
                    p={[x, y - 0.03 - ((j * 7 + i) % 3) * 0.02, 0.2]} s={[0.1 + ((i + j) % 3) * 0.02, 0.26 - ((j * 7 + i) % 3) * 0.04, 0.07]} />
              ))}
            </group>
          ))}
          <Cyl c="#3f4146" p={[0.72, 1.98, 0]} s={[0.16, 0.14, 0.16]} />
          <Cone c="#26925c" p={[0.72, 2.2, 0]} s={[0.22, 0.34, 0.22]} />
        </group>
      );
    case 'neon_sign':
      return (
        <group>
          <Box c="#0b0c0d" p={[0, 1.75, 0]} s={[2.6, 0.7, 0.05]} />
          <Box c={neon} p={[0, 2.08, 0.028]} s={[2.5, 0.02, 0.006]} emissive={2.2} shadow={false} />
          <Box c={neon} p={[0, 1.42, 0.028]} s={[2.5, 0.02, 0.006]} emissive={2.2} shadow={false} />
          <TextPlane text={brand.companyName.toUpperCase()} color={neon} height={0.46} position={[0, 1.75, 0.04]} />
        </group>
      );
    case 'arcade':
      return (
        <group>
          <Box c="#222325" p={[0, 0.85, 0]} s={[0.75, 1.7, 0.7]} />
          <Box c={neon} p={[-0.378, 0.85, 0]} s={[0.006, 1.6, 0.6]} emissive={0.8} shadow={false} />
          <Box c={neon} p={[0.378, 0.85, 0]} s={[0.006, 1.6, 0.6]} emissive={0.8} shadow={false} />
          <Box c="#07060b" p={[0, 1.25, 0.352]} s={[0.62, 0.5, 0.01]} />
          <Screen kind="game" color={neon} alt={alt} p={[0, 1.25, 0.36]} s={[0.56, 0.44]} />
          <Box c={neon} p={[0, 1.62, 0.36]} s={[0.66, 0.14, 0.01]} emissive={2.2} shadow={false} />
          <Box c="#101011" p={[0, 0.92, 0.42]} s={[0.7, 0.06, 0.25]} r={[0.3, 0, 0]} />
          <Cyl c={STEEL} p={[-0.18, 1.0, 0.43]} s={[0.02, 0.1, 0.02]} metal={0.7} />
          <Ball c="#ef4444" p={[-0.18, 1.06, 0.43]} s={[0.06, 0.06, 0.06]} />
          {['#fbbf24', '#34d399', '#3b82f6'].map((c, i) => (
            <Cyl key={c} c={c} p={[0.04 + i * 0.09, 0.965, 0.46 - (i % 2) * 0.05]} s={[0.05, 0.02, 0.05]} emissive={1.2} shadow={false} />
          ))}
          <Box c="#07060b" p={[0, 0.4, 0.352]} s={[0.3, 0.12, 0.01]} />
        </group>
      );
    case 'lamp':
      return (
        <group>
          <Cyl c={STEEL} p={[0, 0.03, 0]} s={[0.36, 0.05, 0.36]} metal={0.6} />
          <Cyl c={STEEL} p={[0, 0.85, 0]} s={[0.04, 1.7, 0.04]} metal={0.6} />
          <Cone c={DARK} p={[0, 1.8, 0]} s={[0.44, 0.3, 0.44]} />
          <Ball c={neon} p={[0, 1.7, 0]} s={[0.24, 0.2, 0.24]} emissive={2.5} shadow={false} />
        </group>
      );
    case 'rug':
      return (
        <group>
          <Box c="#2a2b2e" p={[0, 0.012, 0]} s={[3, 0.02, 2]} shadow={false} />
          <Box c={neon} p={[0, 0.02, 0]} s={[2.6, 0.012, 1.6]} opacity={0.22} shadow={false} />
          <Box c={alt} p={[0, 0.024, 0]} s={[1.8, 0.012, 0.9]} opacity={0.18} shadow={false} />
          <Box c={neon} p={[0, 0.026, 0.86]} s={[2.8, 0.008, 0.04]} emissive={1} shadow={false} />
          <Box c={neon} p={[0, 0.026, -0.86]} s={[2.8, 0.008, 0.04]} emissive={1} shadow={false} />
        </group>
      );
    case 'whiteboard':
      return (
        <group>
          <Box c={STEEL} p={[0, 1.5, 0]} s={[1.9, 1.1, 0.04]} metal={0.6} rough={0.4} />
          <Screen kind="board" color={neon} alt={alt} p={[0, 1.5, 0.022]} s={[1.8, 1.0]} />
          <Box c={STEEL} p={[0, 0.94, 0.05]} s={[1.4, 0.03, 0.08]} metal={0.6} />
          {['#ef4444', '#2563eb', '#16a34a'].map((c, i) => (
            <Box key={c} c={c} p={[-0.3 + i * 0.14, 0.965, 0.05]} s={[0.1, 0.02, 0.02]} />
          ))}
          <Box c="#1f2937" p={[0.4, 0.97, 0.05]} s={[0.14, 0.035, 0.06]} />
        </group>
      );
    case 'elevator':
      return (
        <group>
          <Box c="#1a1f2e" p={[0, 1.25, -0.3]} s={[2, 2.5, 0.4]} metal={0.4} rough={0.5} />
          <Box c={STEEL} p={[0, 1.2, -0.08]} s={[1.56, 2.2, 0.06]} metal={0.8} rough={0.25} />
          {[-0.37, 0.37].map((x) => (
            <group key={x}>
              <Box c="#aab3c5" p={[x, 1.1, -0.04]} s={[0.72, 2.06, 0.03]} metal={0.9} rough={0.18} />
              <Box c="#8791a6" p={[x, 1.1, -0.022]} s={[0.56, 1.7, 0.006]} metal={0.9} rough={0.3} />
            </group>
          ))}
          <Box c="#05070c" p={[0, 1.1, -0.03]} s={[0.025, 2.06, 0.04]} />
          <Box c="#05070c" p={[0, 2.3, -0.06]} s={[0.6, 0.16, 0.05]} />
          <Box c={neon} p={[0, 2.3, -0.03]} s={[0.5, 0.09, 0.006]} emissive={2.4} shadow={false} />
          <Cone c="#34d399" p={[0.62, 2.3, -0.05]} s={[0.1, 0.12, 0.03]} emissive={2.5} shadow={false} />
          <Box c="#0b0f18" p={[0.92, 1.15, -0.09]} s={[0.12, 0.3, 0.04]} />
          <Ball c={alt} p={[0.92, 1.2, -0.065]} s={[0.05, 0.05, 0.02]} emissive={3} shadow={false} />
          <Ball c="#64748b" p={[0.92, 1.09, -0.065]} s={[0.05, 0.05, 0.02]} />
          <Box c={STEEL} p={[0, 0.012, 0.05]} s={[1.56, 0.02, 0.3]} metal={0.8} rough={0.3} />
          <Box c={neon} p={[0, 0.03, 0.2]} s={[1.56, 0.012, 0.03]} emissive={1.6} shadow={false} />
        </group>
      );
    case 'toilet':
      return (
        <group>
          <Box c="#2a3550" p={[-0.48, 0.95, 0]} s={[0.04, 1.8, 0.96]} />
          <Box c="#2a3550" p={[0.48, 0.95, 0]} s={[0.04, 1.8, 0.96]} />
          <Box c="#34415f" p={[0.24, 0.98, 0.47]} s={[0.46, 1.6, 0.03]} r={[0, 0.5, 0]} />
          <Box c={WHITE} p={[0, 0.62, -0.36]} s={[0.4, 0.44, 0.18]} />
          <Box c={STEEL} p={[0, 0.86, -0.36]} s={[0.12, 0.03, 0.08]} metal={0.8} />
          <Cyl c={WHITE} p={[0, 0.22, -0.08]} s={[0.38, 0.4, 0.46]} />
          <Cyl c="#cbd5e1" p={[0, 0.43, -0.08]} s={[0.4, 0.035, 0.48]} />
          <Cyl c="#7dd3fc" p={[0, 0.44, -0.08]} s={[0.26, 0.03, 0.32]} />
          <Cyl c={WHITE} p={[0.4, 0.75, -0.2]} s={[0.1, 0.1, 0.1]} r={[0, 0, Math.PI / 2]} />
          <Box c={alt} p={[0, 1.86, 0]} s={[1, 0.03, 0.96]} emissive={0.9} shadow={false} />
        </group>
      );
    case 'sink':
      return (
        <group>
          <Box c="#2a3550" p={[0, 0.42, -0.08]} s={[1.9, 0.84, 0.5]} />
          <Box c={WHITE} p={[0, 0.87, -0.05]} s={[1.96, 0.06, 0.6]} rough={0.25} />
          {[-0.5, 0.5].map((x) => (
            <group key={x}>
              <Cyl c="#94a3b8" p={[x, 0.895, 0]} s={[0.42, 0.02, 0.32]} metal={0.5} rough={0.3} />
              <Cyl c="#7dd3fc" p={[x, 0.9, 0]} s={[0.3, 0.02, 0.22]} opacity={0.6} />
              <Cyl c={STEEL} p={[x, 0.99, -0.24]} s={[0.035, 0.18, 0.035]} metal={0.9} rough={0.15} />
              <Box c={STEEL} p={[x, 1.07, -0.17]} s={[0.035, 0.03, 0.16]} metal={0.9} rough={0.15} />
              <Box c="#0b1020" p={[x, 1.55, -0.33]} s={[0.8, 0.9, 0.03]} />
              <Box c="#bfe3ff" p={[x, 1.55, -0.312]} s={[0.72, 0.82, 0.006]} metal={0.9} rough={0.05} />
            </group>
          ))}
          <Box c="#f472b6" p={[0, 0.96, -0.2]} s={[0.07, 0.14, 0.07]} />
          <Box c={neon} p={[0, 2.04, -0.32]} s={[1.7, 0.04, 0.04]} emissive={2} shadow={false} />
        </group>
      );
    case 'fridge':
      return (
        <group>
          <Box c="#aab3c5" p={[0, 0.98, -0.05]} s={[0.9, 1.96, 0.74]} metal={0.7} rough={0.3} />
          <Box c="#05070c" p={[0, 1.3, 0.325]} s={[0.9, 0.012, 0.006]} />
          <Box c={STEEL} p={[-0.34, 1.62, 0.34]} s={[0.03, 0.4, 0.03]} metal={0.9} />
          <Box c={STEEL} p={[-0.34, 0.9, 0.34]} s={[0.03, 0.56, 0.03]} metal={0.9} />
          <Box c="#0b1020" p={[0.18, 1.66, 0.325]} s={[0.26, 0.14, 0.006]} />
          <Box c={alt} p={[0.18, 1.66, 0.33]} s={[0.2, 0.06, 0.004]} emissive={2} shadow={false} />
          <Box c="#fde047" p={[0.2, 1.05, 0.326]} s={[0.12, 0.12, 0.004]} />
          <Box c="#f9a8d4" p={[0.05, 0.86, 0.326]} s={[0.12, 0.12, 0.004]} />
        </group>
      );
    case 'kitchen_counter':
      return (
        <group>
          <Box c="#2a3550" p={[0, 0.44, -0.1]} s={[2.9, 0.88, 0.66]} />
          {[-0.97, 0, 0.97].map((x) => (
            <group key={x}>
              <Box c="#34415f" p={[x, 0.44, 0.235]} s={[0.9, 0.76, 0.012]} />
              <Box c={STEEL} p={[x, 0.74, 0.25]} s={[0.4, 0.02, 0.02]} metal={0.8} />
            </group>
          ))}
          <Box c={WHITE} p={[0, 0.91, -0.08]} s={[2.96, 0.06, 0.74]} rough={0.25} />
          {/* cooktop */}
          <Box c="#05070c" p={[-0.95, 0.945, -0.06]} s={[0.8, 0.012, 0.56]} rough={0.1} />
          {[[-1.14, -0.2], [-0.76, -0.2], [-1.14, 0.08], [-0.76, 0.08]].map(([x, z], i) => (
            <Cyl key={i} c={i === 1 ? '#f97316' : '#334155'} p={[x, 0.953, z]} s={[0.24, 0.006, 0.24]} emissive={i === 1 ? 1.6 : 0} shadow={false} />
          ))}
          <Cyl c="#9ca3af" p={[-0.76, 1.02, -0.2]} s={[0.24, 0.13, 0.24]} metal={0.7} rough={0.3} />
          {/* cuba e torneira */}
          <Box c="#94a3b8" p={[0.1, 0.945, -0.06]} s={[0.6, 0.012, 0.44]} metal={0.6} rough={0.3} />
          <Box c="#475569" p={[0.1, 0.95, -0.06]} s={[0.5, 0.012, 0.34]} />
          <Cyl c={STEEL} p={[0.1, 1.06, -0.34]} s={[0.035, 0.24, 0.035]} metal={0.9} rough={0.15} />
          <Box c={STEEL} p={[0.1, 1.17, -0.25]} s={[0.035, 0.03, 0.2]} metal={0.9} rough={0.15} />
          {/* micro-ondas */}
          <Box c="#1a1f2e" p={[1.02, 1.12, -0.12]} s={[0.66, 0.36, 0.46]} />
          <Box c="#05070c" p={[0.94, 1.12, 0.113]} s={[0.42, 0.26, 0.006]} rough={0.1} />
          <Box c="#34d399" p={[1.24, 1.2, 0.113]} s={[0.12, 0.05, 0.004]} emissive={2} shadow={false} />
          {/* armários suspensos e luz de bancada */}
          <Box c="#2a3550" p={[0, 1.95, -0.28]} s={[2.9, 0.56, 0.36]} />
          {[-0.97, 0, 0.97].map((x) => <Box key={x} c="#34415f" p={[x, 1.95, -0.095]} s={[0.9, 0.48, 0.012]} />)}
          <Box c="#fde68a" p={[0, 1.66, -0.2]} s={[2.7, 0.02, 0.05]} emissive={2} shadow={false} />
        </group>
      );
    case 'water_cooler':
      return (
        <group>
          <Box c={WHITE} p={[0, 0.5, 0]} s={[0.42, 1.0, 0.42]} rough={0.4} />
          <Box c="#cbd5e1" p={[0, 0.78, 0.215]} s={[0.34, 0.26, 0.01]} />
          <Box c="#3b82f6" p={[-0.08, 0.8, 0.23]} s={[0.05, 0.05, 0.03]} />
          <Box c="#ef4444" p={[0.08, 0.8, 0.23]} s={[0.05, 0.05, 0.03]} />
          <Box c="#94a3b8" p={[0, 0.63, 0.23]} s={[0.3, 0.02, 0.08]} />
          <Cyl c="#7dd3fc" p={[0, 1.24, 0]} s={[0.34, 0.46, 0.34]} opacity={0.55} />
          <Cyl c="#bae6fd" p={[0, 1.5, 0]} s={[0.14, 0.08, 0.14]} opacity={0.6} />
          <Cyl c={WHITE} p={[0.3, 0.14, 0.1]} s={[0.16, 0.28, 0.16]} />
        </group>
      );
    default:
      return <Box c={MID} p={[0, 0.4, 0]} s={[0.8, 0.8, 0.8]} />;
  }
});
