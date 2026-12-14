import { useEffect, useState } from 'react';
import type { FurnitureType, Layout, Opening, Room, RoomType, Side } from '../../../shared/types.ts';
import { FURNITURE_PRICE, ROOM_PRICE_PER_TILE } from '../../../shared/types.ts';
import { useGame, type BuildState } from '../game/store.ts';
import { CATALOG, FLOORS, ROOM_TYPES, uid } from '../game/catalog.ts';
import { Field, Tabs, fmtMoney } from './common.tsx';
import { Icon } from './icons.tsx';

/** Pegada do móvel em escala (um quadrado por tile): diz mais que um ícone e não depende de emoji. */
function Footprint({ w, d }: { w: number; d: number }) {
  const u = 7, W = w * u, D = d * u;
  return (
    <svg className="footprint" width={30} height={22} viewBox={`-1 -1 ${Math.max(W, 28) + 2} ${Math.max(D, 20) + 2}`} aria-hidden>
      <g transform={`translate(${(Math.max(W, 28) - W) / 2} ${(Math.max(D, 20) - D) / 2})`}>
        <rect width={W} height={D} rx={1} fill="none" stroke="currentColor" strokeWidth={1.2} />
        {Array.from({ length: w - 1 }, (_, i) => <line key={`x${i}`} x1={(i + 1) * u} x2={(i + 1) * u} y1={0} y2={D} stroke="currentColor" strokeOpacity={0.35} />)}
        {Array.from({ length: d - 1 }, (_, i) => <line key={`z${i}`} y1={(i + 1) * u} y2={(i + 1) * u} x1={0} x2={W} stroke="currentColor" strokeOpacity={0.35} />)}
      </g>
    </svg>
  );
}

type Tab = 'furniture' | 'rooms';
const SIDE_LABEL: Record<Side, string> = { n: 'Norte', s: 'Sul', w: 'Oeste', e: 'Leste' };

const overlaps = (a: Room, b: Room) => a.x < b.x + b.w && a.x + a.w > b.x && a.z < b.z + b.d && a.z + a.d > b.z;
const inside = (r: Room, x: number, z: number) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d;

/** Garante que o terreno comporte todas as salas (o escritório cresce). */
function fit(layout: Layout): Layout {
  const width = Math.max(layout.width, ...layout.rooms.map((r) => r.x + r.w));
  const depth = Math.max(layout.depth, ...layout.rooms.map((r) => r.z + r.d));
  return { ...layout, width, depth };
}

/** Procura um espaço livre; se não houver, amplia o terreno para o leste. */
function findFree(layout: Layout, w: number, d: number): { x: number; z: number } {
  const probe = (x: number, z: number) => {
    const c = { x, z, w, d } as Room;
    return !layout.rooms.some((r) => overlaps(c, r));
  };
  for (let z = 0; z + d <= layout.depth; z++) for (let x = 0; x + w <= layout.width; x++) if (probe(x, z)) return { x, z };
  return { x: layout.width + 1, z: 0 };
}

export function BuildMenu() {
  const build = useGame((s) => s.build);
  const office = useGame((s) => s.office)!;
  const setBuild = useGame((s) => s.setBuild);
  const saveBuild = useGame((s) => s.saveBuild);
  const setPanel = useGame((s) => s.setPanel);
  const notify = useGame((s) => s.notify);
  const [tab, setTab] = useState<Tab>('furniture');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') setBuild((b) => ({ ...b, placing: null }));
      if (e.key.toLowerCase() === 'r') rotate();
      if (e.key === 'Delete' || e.key === 'Backspace') removeFurniture();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!build) return null;
  const selF = build.draft.furniture.find((f) => f.id === build.selFurniture);
  const selR = build.draft.rooms.find((r) => r.id === build.selRoom);
  const affordable = office.stats.money - build.cost;

  function rotate() {
    setBuild((b) => b.placing ? { ...b, placeRot: (b.placeRot + 1) % 4 }
      : { ...b, draft: { ...b.draft, furniture: b.draft.furniture.map((f) => (f.id === b.selFurniture ? { ...f, rot: (f.rot + 1) % 4 } : f)) } });
  }
  function removeFurniture() {
    setBuild((b) => ({ ...b, selFurniture: null, draft: { ...b.draft, furniture: b.draft.furniture.filter((f) => f.id !== b.selFurniture) } }));
  }

  /** Aplica uma alteração na sala selecionada, validando sobreposição. Móveis acompanham o deslocamento. */
  const editRoom = (patch: Partial<Room>, extraCost = 0) => {
    if (!selR) return;
    const next = { ...selR, ...patch };
    if (next.w < 3 || next.d < 3) return notify('warning', 'Tamanho mínimo de sala: 3 × 3.');
    if (next.x < 0 || next.z < 0) return notify('warning', 'A sala não pode sair do terreno pelo norte/oeste.');
    if (build.draft.rooms.some((r) => r.id !== next.id && overlaps(next, r))) return notify('warning', 'Não há espaço: colidiria com outra sala.');
    if (extraCost > affordable) return notify('warning', 'Dinheiro insuficiente para ampliar.');
    const dx = next.x - selR.x;
    const dz = next.z - selR.z;
    setBuild((b): BuildState => {
      const furniture = dx || dz ? b.draft.furniture.map((f) => (inside(selR, f.x, f.z) ? { ...f, x: f.x + dx, z: f.z + dz } : f)) : b.draft.furniture;
      const clampOpen = (o: Opening): Opening => {
        const L = o.side === 'n' || o.side === 's' ? next.w : next.d;
        return { ...o, offset: Math.max(0, Math.min(o.offset, L - o.width)) };
      };
      const fixed = { ...next, doors: next.doors.map(clampOpen), windows: next.windows.map(clampOpen) };
      return { ...b, cost: b.cost + Math.max(0, extraCost), draft: fit({ ...b.draft, furniture, rooms: b.draft.rooms.map((r) => (r.id === fixed.id ? fixed : r)) }) };
    });
  };
  const resize = (dw: number, dd: number) => {
    if (!selR) return;
    const grow = (selR.w + dw) * (selR.d + dd) - selR.w * selR.d;
    editRoom({ w: selR.w + dw, d: selR.d + dd }, grow > 0 ? grow * ROOM_PRICE_PER_TILE : 0);
  };

  const addRoom = (type: RoomType) => {
    const w = 8, d = 6;
    const price = w * d * ROOM_PRICE_PER_TILE;
    if (price > affordable) return notify('warning', `Dinheiro insuficiente (${fmtMoney(price)}).`);
    const def = ROOM_TYPES[type];
    setBuild((b) => {
      const pos = findFree(b.draft, w, d);
      const room: Room = {
        id: `room_${uid()}`, name: def.label, type, ...pos, w, d, floor: def.floor, wallColor: '#30343c', lightColor: def.light,
        lightIntensity: 1, doors: [{ side: 's', offset: 3, width: 2 }], windows: [],
      };
      return { ...b, cost: b.cost + price, selRoom: room.id, selFurniture: null, draft: fit({ ...b.draft, rooms: [...b.draft.rooms, room] }) };
    });
    notify('info', 'Sala criada. Ajuste posição, tamanho e portas no painel.');
  };

  const removeRoom = () => {
    if (!selR) return;
    const used = Object.values(useGame.getState().agents).filter((a) => a.department === selR.id).length;
    if (used) return notify('warning', `${used} agente(s) trabalham nesta sala. Mude o departamento deles antes.`);
    if (!confirm(`Demolir "${selR.name}" e os móveis dentro dela?`)) return;
    setBuild((b) => ({ ...b, selRoom: null, draft: { ...b.draft, rooms: b.draft.rooms.filter((r) => r.id !== selR.id), furniture: b.draft.furniture.filter((f) => !inside(selR, f.x, f.z)) } }));
  };

  const openings = (kind: 'doors' | 'windows') => selR && (
    <div className="openings">
      {selR[kind].map((o, i) => {
        const L = o.side === 'n' || o.side === 's' ? selR.w : selR.d;
        const set = (p: Partial<Opening>) => editRoom({ [kind]: selR[kind].map((x, j) => (j === i ? { ...x, ...p } : x)) });
        return (
          <div key={i} className="opening">
            <select value={o.side} onChange={(e) => set({ side: e.target.value as Side, offset: 1 })}>
              {(Object.keys(SIDE_LABEL) as Side[]).map((s) => <option key={s} value={s}>{SIDE_LABEL[s]}</option>)}
            </select>
            <input type="range" min={0} max={Math.max(0, L - o.width)} value={o.offset} onChange={(e) => set({ offset: +e.target.value })} title="Posição na parede" />
            <button className="btn sm" aria-label="Remover" onClick={() => editRoom({ [kind]: selR[kind].filter((_, j) => j !== i) })}><Icon name="x" size={13} /></button>
          </div>
        );
      })}
      <button className="btn sm" onClick={() => editRoom({ [kind]: [...selR[kind], { side: 's', offset: 1, width: 2 }] })}>
        + {kind === 'doors' ? 'Porta' : 'Janela'}
      </button>
    </div>
  );

  return (
    <div className="build">
      <div className="build-bar">
        <strong className="inline-ico"><Icon name="layout" size={15} />Modo construção</strong>
        <button className="btn" onClick={() => setPanel(null)}>Cancelar</button>
        <button className="btn primary" disabled={build.cost > office.stats.money} onClick={saveBuild}>Salvar layout</button>
      </div>

      <div className="build-panel">
        <Tabs value={tab} onChange={setTab} items={[['furniture', 'Móveis'], ['rooms', 'Salas']]} />
        {tab === 'furniture' && (
          <>
            <div className="catalog">
              {(Object.keys(CATALOG) as FurnitureType[]).map((t) => (
                <button key={t} className={build.placing === t ? 'on' : ''} disabled={FURNITURE_PRICE[t] > affordable}
                  onClick={() => setBuild((b) => ({ ...b, placing: b.placing === t ? null : t, selFurniture: null, selRoom: null }))}>
                  <Footprint w={CATALOG[t].w} d={CATALOG[t].d} />{CATALOG[t].label}
                </button>
              ))}
            </div>
            <p className="muted small">
              {build.placing ? 'Clique no chão para posicionar. R gira, Esc cancela.' : 'Escolha um móvel para comprar, ou arraste um móvel existente para mover.'}
            </p>
          </>
        )}
        {tab === 'rooms' && (
          <>
            <div className="catalog">
              {(Object.keys(ROOM_TYPES) as RoomType[]).map((t) => (
                <button key={t} onClick={() => addRoom(t)}><i className="swatch" style={{ background: ROOM_TYPES[t].light }} />{ROOM_TYPES[t].label}</button>
              ))}
            </div>
            <p className="muted small">Clique no piso de uma sala para editá-la.</p>
          </>
        )}
      </div>

      {(selF || build.placing) && (
        <div className="build-sel">
          <b>{CATALOG[(selF?.type ?? build.placing)!].label}</b>
          <button className="btn sm" onClick={rotate}><Icon name="rotate" size={13} />Girar</button>
          {selF && <input type="color" value={selF.color ?? office.brand.primary} title="Cor do neon"
            onChange={(e) => setBuild((b) => ({ ...b, draft: { ...b.draft, furniture: b.draft.furniture.map((f) => (f.id === selF.id ? { ...f, color: e.target.value } : f)) } }))} />}
          {selF && <button className="btn sm danger" onClick={removeFurniture}>Remover</button>}
          {build.placing && <button className="btn sm" onClick={() => setBuild((b) => ({ ...b, placing: null }))}>Parar</button>}
        </div>
      )}

      {selR && (
        <div className="room-edit">
          <header><b>Editar sala</b><button className="x" aria-label="Fechar" onClick={() => setBuild((b) => ({ ...b, selRoom: null }))}><Icon name="x" size={14} /></button></header>
          <Field label="Nome"><input value={selR.name} onChange={(e) => editRoom({ name: e.target.value })} maxLength={28} /></Field>
          <div className="grid2">
            <Field label="Tipo">
              <select value={selR.type} onChange={(e) => editRoom({ type: e.target.value as RoomType })}>
                {(Object.keys(ROOM_TYPES) as RoomType[]).map((t) => <option key={t} value={t}>{ROOM_TYPES[t].label}</option>)}
              </select>
            </Field>
            <Field label="Piso">
              <select value={selR.floor} onChange={(e) => editRoom({ floor: e.target.value })}>
                {Object.entries(FLOORS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </Field>
            <Field label="Parede"><input type="color" value={selR.wallColor} onChange={(e) => editRoom({ wallColor: e.target.value })} /></Field>
            <Field label="Luz / neon"><input type="color" value={selR.lightColor} onChange={(e) => editRoom({ lightColor: e.target.value })} /></Field>
          </div>
          <Field label={`Intensidade da luz (${selR.lightIntensity.toFixed(1)})`}>
            <input type="range" min={0} max={2} step={0.1} value={selR.lightIntensity} onChange={(e) => editRoom({ lightIntensity: +e.target.value })} />
          </Field>
          <span className="k">Mover paredes (posição)</span>
          <div className="steps">
            <button className="btn sm" aria-label="Oeste" onClick={() => editRoom({ x: selR.x - 1 })}><Icon name="left" size={14} /></button>
            <button className="btn sm" aria-label="Norte" onClick={() => editRoom({ z: selR.z - 1 })}><Icon name="up" size={14} /></button>
            <button className="btn sm" aria-label="Sul" onClick={() => editRoom({ z: selR.z + 1 })}><Icon name="down" size={14} /></button>
            <button className="btn sm" aria-label="Leste" onClick={() => editRoom({ x: selR.x + 1 })}><Icon name="right" size={14} /></button>
          </div>
          <span className="k">Tamanho: {selR.w} × {selR.d}</span>
          <div className="steps">
            <button className="btn sm" onClick={() => resize(-1, 0)}>Largura −</button>
            <button className="btn sm" onClick={() => resize(1, 0)}>Largura +</button>
            <button className="btn sm" onClick={() => resize(0, -1)}>Fundo −</button>
            <button className="btn sm" onClick={() => resize(0, 1)}>Fundo +</button>
          </div>
          <span className="k">Portas</span>{openings('doors')}
          <span className="k">Janelas</span>{openings('windows')}
          <button className="btn sm danger" onClick={removeRoom}>Demolir sala</button>
        </div>
      )}
    </div>
  );
}
