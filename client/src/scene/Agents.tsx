import { createRef, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { Agent, AgentStatus, Brand, Layout } from '../../../shared/types.ts';
import { activityLabel, bondLevel } from '../../../shared/types.ts';
import { useGame } from '../game/store.ts';
import { assignSpots, buildGrid, findPath, type NavGrid, type Spot } from '../game/nav.ts';
import { Character, type Anim, type Pose } from './Character.tsx';
import { Cyl } from './prims.tsx';

export const STATUS_ICON: Record<AgentStatus, string> = {
  working: '⚙️', researching: '🔎', writing: '✍️', reviewing: '📝', publishing: '📤', talking: '💬',
  meeting: '👥', resting: '☕', idle: '⏳', problem: '⚠️', offline: '💤',
};
export const STATUS_COLOR: Record<AgentStatus, string> = {
  working: '#f5b942', researching: '#22d3ee', writing: '#f5b942', reviewing: '#f472b6', publishing: '#34d399',
  talking: '#fbbf24', meeting: '#fde68a', resting: '#94a3b8', idle: '#9ca3af', problem: '#ef4444', offline: '#4b5563',
};

/** Camada DOM fixa onde as etiquetas são desenhadas (evita recriação dos rótulos). */
export const tagLayer = createRef<HTMLDivElement>();

const SPEED = 2.6;

function animFor(status: AgentStatus, sit: boolean): Anim {
  if (status === 'offline') return sit ? 'off' : 'stand';
  if (status === 'talking' || status === 'meeting') return sit ? 'sit_talk' : 'talk';
  if (status === 'resting') return sit ? 'rest' : 'stand';
  if (status === 'idle' || status === 'problem') return sit ? 'sit_idle' : 'stand';
  return sit ? 'sit_work' : 'stand';
}

function Indicator({ agent, selected }: { agent: Agent; selected: boolean }) {
  const bubble = useGame((s) => s.bubbles[agent.id]);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!bubble) return;
    const t = setTimeout(() => tick((n) => n + 1), Math.max(0, bubble.until - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [bubble]);
  const showBubble = bubble && bubble.until > Date.now();
  // cada agente fala numa de três alturas: balões de quem está lado a lado não ficam um em cima do outro
  const lift = ([...agent.id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 3) * 34;
  const rooms = useGame((s) => s.office?.layout.rooms) ?? [];
  const dating = useGame((s) => Object.keys(agent.relationships).some((id) => s.agents[id] && bondLevel(agent, s.agents[id]) === 'partner'));
  const color = STATUS_COLOR[agent.status];
  return (
    <Html portal={tagLayer as React.RefObject<HTMLElement>} position={[0, 2.15, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div className="tag-wrap">
        {showBubble && <div className="bubble-wrap" style={{ marginBottom: lift }}><div className="bubble">{bubble.text}</div></div>}
        <div className={`tag ${selected ? 'sel' : ''}`} style={{ borderColor: color }}>
          <span className="tag-ico">{STATUS_ICON[agent.status]}</span>
          <span className="tag-name">{agent.name}</span>
          {dating && <span title="Namorando">💕</span>}
          {agent.connection.provider === 'demo' && <span className="tag-demo">DEMO</span>}
        </div>
        {selected && <div className="tag-task">{activityLabel(agent, rooms)}</div>}
        {agent.progress > 0 && agent.progress < 1 && (
          <div className="tag-bar"><i style={{ width: `${agent.progress * 100}%`, background: color }} /></div>
        )}
      </div>
    </Html>
  );
}

function AgentActor({ agent, spot, grid, brand, entrance }: { agent: Agent; spot: Spot; grid: NavGrid; brand: Brand; entrance: { x: number; z: number } | null }) {
  const group = useRef<THREE.Group>(null);
  const pose = useRef<Pose>({ anim: 'stand', phase: (agent.createdAt % 1000) / 100 });
  const rt = useRef({ init: false, x: spot.x, z: spot.z, path: [] as { x: number; z: number }[], arrived: true, rot: spot.face });
  const selected = useGame((s) => s.selectedAgent === agent.id);
  const building = useGame((s) => !!s.build);
  const selectAgent = useGame((s) => s.selectAgent);

  useEffect(() => {
    const r = rt.current;
    if (!r.init) {
      r.init = true;
      const fresh = Date.now() - agent.createdAt < 15000 && entrance;
      if (!fresh) { r.x = spot.x; r.z = spot.z; r.rot = spot.face; r.arrived = true; return; }
      r.x = entrance.x; r.z = entrance.z; // recém-contratado entra pela recepção
    }
    const path = findPath(grid, r.x, r.z, spot.x, spot.z);
    if (!path) { r.x = spot.x; r.z = spot.z; r.rot = spot.face; r.arrived = true; r.path = []; return; }
    r.path = path;
    r.arrived = false;
  }, [spot.x, spot.z, grid]);

  useFrame((_, dt) => {
    const r = rt.current;
    const g = group.current;
    if (!g) return;
    if (!r.arrived) {
      const tgt = r.path[0] ?? spot;
      const dx = tgt.x - r.x;
      const dz = tgt.z - r.z;
      const dist = Math.hypot(dx, dz);
      const step = SPEED * Math.min(dt, 0.5);
      if (dist <= step) {
        r.x = tgt.x; r.z = tgt.z;
        if (r.path.length) r.path.shift();
        else r.arrived = true;
      } else {
        r.x += (dx / dist) * step;
        r.z += (dz / dist) * step;
        r.rot = Math.atan2(dx, dz);
      }
      pose.current.anim = 'walk';
    } else {
      r.rot = spot.face;
      pose.current.anim = animFor(agent.status, spot.sit);
    }
    g.position.set(r.x, 0, r.z);
    let d = r.rot - g.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    g.rotation.y += d * Math.min(1, dt * 10);
  });

  const color = STATUS_COLOR[agent.status];
  return (
    <group ref={group}>
      <Character appearance={agent.appearance} accent={brand.primary} pose={pose} dim={agent.status === 'offline'} />
      <Cyl c={color} p={[0, 0.03, 0]} s={[selected ? 1.0 : 0.7, 0.015, selected ? 1.0 : 0.7]} emissive={selected ? 2.4 : 1.2} opacity={0.55} shadow={false} />
      {/* área de clique generosa (funciona bem no toque) */}
      <mesh position={[0, 0.95, 0]}
        onClick={(e) => { if (building) return; e.stopPropagation(); selectAgent(agent.id); }}
        onPointerOver={() => { if (!building) document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = ''; }}>
        <cylinderGeometry args={[0.45, 0.45, 1.9, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <Indicator agent={agent} selected={selected} />
    </group>
  );
}

export function Agents({ layout, brand }: { layout: Layout; brand: Brand }) {
  const agentsMap = useGame((s) => s.agents);
  const agents = useMemo(() => Object.values(agentsMap), [agentsMap]);
  const grid = useMemo(() => buildGrid(layout), [layout]);
  const spots = useMemo(() => assignSpots(grid, agents), [grid, agents]);
  const entrance = useMemo(() => {
    // quem chega sai do elevador; sem hall de elevadores, entra pela recepção
    const lift = layout.rooms.find((x) => x.type === 'elevator');
    if (lift) return { x: lift.x + 1.5, z: lift.z + lift.d / 2 };
    const r = layout.rooms.find((x) => x.type === 'reception') ?? layout.rooms[0];
    return r ? { x: r.x + r.w / 2, z: r.z + r.d - 0.5 } : null;
  }, [layout]);
  return (
    <>
      {agents.map((a) => spots[a.id] && (
        <AgentActor key={a.id} agent={a} spot={spots[a.id]} grid={grid} brand={brand} entrance={entrance} />
      ))}
    </>
  );
}
