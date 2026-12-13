import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, OrthographicCamera } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { Brand, Furniture, Layout, Room } from '../../../shared/types.ts';
import { FURNITURE_PRICE } from '../../../shared/types.ts';
import { useGame } from '../game/store.ts';
import { CATALOG, footprint, uid } from '../game/catalog.ts';
import { Building } from './Building.tsx';
import { FurnitureModel } from './FurnitureModels.tsx';
import { Agents } from './Agents.tsx';
import { Box } from './prims.tsx';
import { City } from './City.tsx';

const snap = (v: number) => Math.round(v * 2) / 2;

function CameraRig({ layout, locked }: { layout: Layout; locked: boolean }) {
  const size = useThree((s) => s.size);
  const cam = useRef<THREE.OrthographicCamera>(null);
  // Reenquadra só quando o prédio ou a janela mudam de tamanho; fora isso a câmera é do usuário.
  const bucket = [layout.width, layout.depth, Math.round(size.width / 80), Math.round(size.height / 80)].join('x');
  const view = useMemo(() => {
    const span = layout.width + layout.depth;
    // o painel de atividade cobre a esquerda no desktop: enquadra no espaço livre
    const panel = size.width > 760 && useGame.getState().activityOpen ? 340 : 0;
    // com a cidade ligada, abre um pouco o enquadramento para caber o letreiro e os vizinhos
    const wide = useGame.getState().city ? 0.86 : 1;
    const zoom = Math.max(7, Math.min((size.width - panel) / (span * 0.74), size.height / (span * 0.5 + 6)) * wide);
    const shift = panel / 2 / zoom / Math.SQRT2;
    const tx = layout.width / 2 - shift;
    const tz = layout.depth / 2 + shift;
    return { zoom, target: [tx, 0, tz] as [number, number, number], position: [tx + 120, 140, tz + 120] as [number, number, number] };
  }, [bucket]);
  useEffect(() => {
    if (!cam.current) return;
    cam.current.zoom = view.zoom;
    cam.current.updateProjectionMatrix();
  }, [view]);
  return (
    <>
      <OrthographicCamera ref={cam} makeDefault position={view.position} near={1} far={900} zoom={20} />
      <OrbitControls
        makeDefault enabled={!locked} target={view.target} enableDamping dampingFactor={0.12}
        minZoom={7} maxZoom={140} minPolarAngle={0.3} maxPolarAngle={1.25} screenSpacePanning={false}
        mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }}
        touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }}
      />
    </>
  );
}

function Lights({ layout, shadows }: { layout: Layout; shadows: boolean }) {
  const cx = layout.width / 2;
  const cz = layout.depth / 2;
  const ext = Math.max(layout.width, layout.depth) * 0.75;
  const target = useMemo(() => { const o = new THREE.Object3D(); o.position.set(cx, 0, cz); return o; }, [cx, cz]);
  return (
    <>
      <ambientLight intensity={1.9} color="#d6ccff" />
      <hemisphereLight args={["#cdb8ff", "#313336", 1.3]} />
      <primitive object={target} />
      <directionalLight position={[cx + 18, 34, cz + 12]} target={target} intensity={2.8} color="#fff4ff" castShadow={shadows}
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005}
        shadow-camera-left={-ext} shadow-camera-right={ext} shadow-camera-top={ext} shadow-camera-bottom={-ext} shadow-camera-far={120} />
    </>
  );
}

function FurnitureLayer({ layout, brand, setLocked }: { layout: Layout; brand: Brand; setLocked: (v: boolean) => void }) {
  const build = useGame((s) => s.build);
  const setBuild = useGame((s) => s.setBuild);
  const dragging = useRef<string | null>(null);
  const [ghost, setGhost] = useState<{ x: number; z: number } | null>(null);

  const onMove = (e: ThreeEvent<PointerEvent>) => {
    if (!build) return;
    const x = snap(e.point.x);
    const z = snap(e.point.z);
    if (dragging.current) {
      const id = dragging.current;
      setBuild((b) => ({ ...b, draft: { ...b.draft, furniture: b.draft.furniture.map((f) => (f.id === id ? { ...f, x, z } : f)) } }));
    } else if (build.placing && (!ghost || ghost.x !== x || ghost.z !== z)) setGhost({ x, z });
  };
  const endDrag = () => { if (dragging.current) { dragging.current = null; setLocked(false); } };
  const onPlace = (e: ThreeEvent<MouseEvent>) => {
    if (!build?.placing) return;
    e.stopPropagation();
    const type = build.placing;
    const item: Furniture = { id: `f_${uid()}`, type, x: snap(e.point.x), z: snap(e.point.z), rot: build.placeRot };
    setBuild((b) => ({ ...b, cost: b.cost + FURNITURE_PRICE[type], selFurniture: item.id, draft: { ...b.draft, furniture: [...b.draft.furniture, item] } }));
  };

  return (
    <>
      {layout.furniture.map((f) => {
        const sel = build?.selFurniture === f.id;
        const fp = footprint(f);
        return (
          <group key={f.id}>
            <group position={[f.x, 0, f.z]} rotation={[0, f.rot * (Math.PI / 2), 0]}
              onPointerDown={build && !build.placing ? (e) => {
                e.stopPropagation();
                dragging.current = f.id;
                setLocked(true);
                setBuild((b) => ({ ...b, selFurniture: f.id, selRoom: null }));
              } : undefined}
              onPointerUp={build ? endDrag : undefined}>
              <FurnitureModel type={f.type} brand={brand} color={f.color} />
            </group>
            {sel && (
              <Box c="#ffffff" p={[(fp.x0 + fp.x1 + 1) / 2, 0.04, (fp.z0 + fp.z1 + 1) / 2]} s={[fp.x1 - fp.x0 + 1, 0.02, fp.z1 - fp.z0 + 1]} opacity={0.35} emissive={1.5} shadow={false} />
            )}
          </group>
        );
      })}
      {build && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[layout.width / 2, 0.005, layout.depth / 2]}
          onPointerMove={onMove} onPointerUp={endDrag} onClick={onPlace}>
          <planeGeometry args={[layout.width + 40, layout.depth + 40]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {build?.placing && ghost && (
        <group position={[ghost.x, 0.05, ghost.z]} rotation={[0, build.placeRot * (Math.PI / 2), 0]}>
          <FurnitureModel type={build.placing} brand={brand} />
          <Box c={brand.secondary} p={[0, 0, 0]} s={[CATALOG[build.placing].w, 0.03, CATALOG[build.placing].d]} opacity={0.4} emissive={1.5} shadow={false} />
        </group>
      )}
    </>
  );
}

function RoomHighlight({ r }: { r: Room }) {
  return <Box c="#ffffff" p={[r.x + r.w / 2, 0.035, r.z + r.d / 2]} s={[r.w, 0.02, r.d]} opacity={0.14} emissive={1.2} shadow={false} />;
}

export function OfficeScene() {
  const office = useGame((s) => s.office)!;
  const build = useGame((s) => s.build);
  const quality = useGame((s) => s.quality);
  const city = useGame((s) => s.city);
  const setBuild = useGame((s) => s.setBuild);
  const selectAgent = useGame((s) => s.selectAgent);
  const [locked, setLocked] = useState(false);
  const layout = build ? build.draft : office.layout;
  const brand = office.brand;
  const selRoom = build?.selRoom ? layout.rooms.find((r) => r.id === build.selRoom) : null;
  const high = quality === 'high';

  const onFloor = (r: Room, e: ThreeEvent<MouseEvent>) => {
    if (!build || build.placing) return;
    e.stopPropagation();
    setBuild((b) => ({ ...b, selRoom: r.id, selFurniture: null }));
  };

  return (
    <Canvas shadows={high} dpr={[1, high ? 1.75 : 1.25]} gl={{ antialias: true, powerPreference: 'high-performance' }}
      onPointerMissed={() => { if (!build) selectAgent(null); }}
      onContextMenu={(e) => e.preventDefault()}>
      <color attach="background" args={[brand.background]} />
      <CameraRig layout={layout} locked={locked} />
      <Lights layout={layout} shadows={high} />
      <Building layout={layout} brand={brand} onFloor={build ? onFloor : undefined}
        onGround={build ? () => { if (!build.placing) setBuild((b) => ({ ...b, selRoom: null, selFurniture: null })); } : undefined} />
      <FurnitureLayer layout={layout} brand={brand} setLocked={setLocked} />
      {selRoom && <RoomHighlight r={selRoom} />}
      <Agents layout={layout} brand={brand} />
      {city && <City layout={layout} brand={brand} light={!high} cityName={office.settings.cityName?.trim() || 'Fantom City'} />}
      {high && (
        <EffectComposer multisampling={0}>
          <Bloom intensity={0.75} luminanceThreshold={1} luminanceSmoothing={0.2} mipmapBlur />
        </EffectComposer>
      )}
    </Canvas>
  );
}
