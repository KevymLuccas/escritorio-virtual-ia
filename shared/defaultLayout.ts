import type { Brand, Furniture, FurnitureType, Layout, Room, RoomType } from './types.ts';

export function defaultBrand(companyName: string): Brand {
  return {
    companyName,
    logo: null,
    primary: '#f5b942',
    secondary: '#d7dde6',
    background: '#07080a',
    theme: 'night',
  };
}

const RW = 10; // largura padrão das salas
const RD = 7; // profundidade padrão
const ROW_Z = [0, 10, 20];

interface RoomSpec { type: RoomType; name: string; floor: string; light: string }

const GRID: RoomSpec[][] = [
  [
    { type: 'newsroom', name: 'Redação', floor: 'carpet_purple', light: '#f5b942' },
    { type: 'tech', name: 'Tecnologia', floor: 'tech_grid', light: '#22d3ee' },
    { type: 'economy', name: 'Economia', floor: 'carpet_dark', light: '#34d399' },
    { type: 'servers', name: 'Servidores', floor: 'metal', light: '#3b82f6' },
  ],
  [
    { type: 'sports', name: 'Esportes', floor: 'carpet_dark', light: '#f97316' },
    { type: 'meeting', name: 'Sala de Reuniões', floor: 'wood_dark', light: '#fde68a' },
    { type: 'editing', name: 'Edição', floor: 'carpet_purple', light: '#fb923c' },
    { type: 'entertainment', name: 'Entretenimento', floor: 'carpet_dark', light: '#f87171' },
  ],
  [
    { type: 'studio', name: 'Estúdio', floor: 'studio', light: '#ef4444' },
    { type: 'reception', name: 'Recepção', floor: 'marble', light: '#e5e7eb' },
    { type: 'cafeteria', name: 'Cafeteria', floor: 'wood_light', light: '#fbbf24' },
    { type: 'lounge', name: 'Descanso', floor: 'wood_dark', light: '#94a3b8' },
  ],
];

let seq = 0;
const f = (type: FurnitureType, x: number, z: number, rot = 0, color?: string): Furniture =>
  ({ id: `f${++seq}`, type, x, z, rot, ...(color ? { color } : {}) });

function desks(ox: number, oz: number, n = 4): Furniture[] {
  const spots = [[3, 1.5], [7, 1.5], [3, 4.5], [7, 4.5]];
  return spots.slice(0, n).map(([x, z]) => f('desk', ox + x, oz + z));
}

function furnish(type: RoomType, ox: number, oz: number): Furniture[] {
  const at = (t: FurnitureType, x: number, z: number, rot = 0) => f(t, ox + x, oz + z, rot);
  switch (type) {
    case 'newsroom':
      return [...desks(ox, oz), at('tv', 5, 0.3), at('whiteboard', 9.6, 3.5, 3), at('plant', 0.5, 0.5), at('plant', 9.5, 6.5)];
    case 'tech':
      return [...desks(ox, oz), at('server_rack', 9.5, 0.5), at('arcade', 0.5, 6.5, 2), at('plant', 0.5, 0.5), at('tv', 5, 0.3)];
    case 'economy':
      return [...desks(ox, oz), at('tv', 5, 0.3), at('bookshelf', 9.6, 3.5, 3), at('plant', 0.5, 0.5), at('lamp', 9.5, 6.5)];
    case 'sports':
      return [...desks(ox, oz), at('tv', 5, 0.3), at('plant', 9.5, 0.5), at('rug', 5, 3.5), at('neon_sign', 0.2, 3.5, 1)];
    case 'entertainment':
      return [...desks(ox, oz, 3), at('sofa', 7.5, 5, 2), at('arcade', 9.5, 0.5), at('neon_sign', 5, 0.2), at('plant', 0.5, 0.5)];
    case 'servers':
      return [
        ...[1.5, 3.5, 5.5, 7.5].map((x) => at('server_rack', x, 1)),
        ...[1.5, 3.5, 5.5].map((x) => at('server_rack', x, 3.5)),
        at('desk', 8, 4.5),
      ];
    case 'meeting':
      return [at('meeting_table', 5, 3.5), at('tv', 5, 0.3), at('whiteboard', 9.6, 3.5, 3), at('plant', 0.5, 0.5), at('plant', 9.5, 6.5)];
    case 'editing':
      return [at('editing_station', 2.5, 1.5), at('editing_station', 6.5, 1.5), at('editing_station', 2.5, 4.5), at('sofa', 8, 5, 2), at('lamp', 9.5, 0.5)];
    case 'studio':
      return [at('desk', 5, 1.5, 2), at('camera', 3.5, 4.5, 2), at('camera', 6.5, 4.5, 2), at('tv', 5, 0.3), at('lamp', 1.5, 1.5), at('lamp', 8.5, 1.5), at('neon_sign', 0.2, 3.5, 1)];
    case 'reception':
      return [at('reception_desk', 5, 2.5), at('neon_sign', 5, 0.2), at('sofa', 1.5, 5, 1), at('sofa', 8.5, 5, 3), at('plant', 0.5, 0.5), at('plant', 9.5, 0.5), at('rug', 5, 5)];
    case 'cafeteria':
      return [
        at('coffee_machine', 1, 0.5), at('vending', 3.5, 0.5),
        at('table', 3.5, 3.5), at('chair', 2.5, 3.5, 1), at('chair', 4.5, 3.5, 3),
        at('table', 7.5, 3.5), at('chair', 6.5, 3.5, 1), at('chair', 8.5, 3.5, 3),
        at('plant', 9.5, 0.5), at('plant', 0.5, 6.5),
      ];
    case 'lounge':
      return [at('sofa', 2.5, 1, 0), at('sofa', 2.5, 4.5, 2), at('rug', 2.5, 2.8), at('bed_pod', 6.5, 1.5), at('bed_pod', 8.5, 1.5), at('arcade', 9.5, 6.5, 2), at('tv', 5, 0.3), at('plant', 0.5, 6.5)];
    default:
      return [];
  }
}

// ---------- Modelos de escritório ----------
export type OfficeTemplate = 'tech' | 'news';
export const TEMPLATES: Record<OfficeTemplate, { label: string; hint: string }> = {
  tech: { label: 'Empresa de tecnologia', hint: '9 salas: desenvolvimento, IA, DevOps, produto, reunião, copa, recepção, banheiros e elevadores' },
  news: { label: 'Redação de jornal', hint: '12 salas: redação, editorias, estúdio, edição, servidores e convivência' },
};
export const isTemplate = (v: unknown): v is OfficeTemplate => v === 'tech' || v === 'news';
export const layoutFor = (t: OfficeTemplate): Layout => (t === 'news' ? newsLayout() : techLayout());
/** Layout de um escritório novo quando nenhum modelo é informado. */
export const defaultLayout = (): Layout => techLayout();

interface TechRoom extends RoomSpec { x: number; w: number; items: [FurnitureType, number, number, number?][] }
const D2 = (xs: number[]): [FurnitureType, number, number][] => xs.flatMap((x) => [['desk', x, 1.5], ['desk', x, 4.5]] as [FurnitureType, number, number][]);

const TECH_ROWS: TechRoom[][] = [
  [
    { type: 'dev', name: 'Desenvolvimento', floor: 'tech_grid', light: '#f5b942', x: 0, w: 12,
      items: [...D2([2, 6, 10]), ['tv', 8, 0.3], ['whiteboard', 11.6, 3.5, 3], ['plant', 0.5, 0.5], ['plant', 11.5, 6.5], ['arcade', 0.5, 6.5, 2]] },
    { type: 'ai', name: 'Laboratório de IA', floor: 'carpet_purple', light: '#e5e7eb', x: 12, w: 10,
      items: [...D2([3, 7]), ['server_rack', 9.5, 0.5], ['server_rack', 9.5, 1.5], ['tv', 5, 0.3], ['neon_sign', 0.2, 3.5, 1], ['plant', 0.5, 0.5], ['lamp', 9.5, 6.5]] },
    { type: 'servers', name: 'DevOps & Servidores', floor: 'metal', light: '#38bdf8', x: 22, w: 6,
      items: [['server_rack', 0.5, 1.5], ['server_rack', 1.5, 1.5], ['server_rack', 2.5, 1.5], ['server_rack', 3.5, 1.5], ['server_rack', 0.5, 3.5], ['server_rack', 1.5, 3.5], ['desk', 4, 4.5]] },
    { type: 'restroom', name: 'Banheiros', floor: 'tile', light: '#94a3b8', x: 28, w: 6,
      items: [['toilet', 0.5, 0.5], ['toilet', 2.5, 0.5], ['toilet', 4.5, 0.5], ['sink', 0.5, 4, 1], ['plant', 5.5, 6.5]] },
  ],
  [
    { type: 'design', name: 'Produto & Design', floor: 'carpet_dark', light: '#fb923c', x: 0, w: 8,
      items: [['desk', 2, 1.5], ['desk', 6, 1.5], ['desk', 2, 4.5], ['sofa', 6, 5, 2], ['whiteboard', 7.6, 3.5, 3], ['plant', 0.5, 0.5], ['lamp', 0.5, 6.5]] },
    { type: 'meeting', name: 'Sala de Reunião', floor: 'wood_dark', light: '#fde68a', x: 8, w: 7,
      items: [['meeting_table', 3.5, 3.5], ['tv', 3.5, 6.7, 2], ['whiteboard', 6.6, 3.5, 3], ['plant', 0.5, 0.5], ['plant', 0.5, 6.5]] },
    { type: 'cafeteria', name: 'Copa & Cozinha', floor: 'wood_light', light: '#fbbf24', x: 15, w: 7,
      items: [['fridge', 0.5, 0.5], ['water_cooler', 1.5, 0.5], ['kitchen_counter', 5.5, 0.5], ['coffee_machine', 0.5, 3, 1], ['vending', 0.5, 5.5, 1],
        ['table', 2.5, 3.5], ['chair', 1.5, 3.5, 1], ['chair', 3.5, 3.5, 3], ['table', 5.5, 3.5], ['chair', 4.5, 3.5, 1], ['chair', 6.5, 3.5, 3],
        ['sofa', 2, 6, 2], ['sofa', 5, 6, 2], ['plant', 6.5, 6.5]] },
    { type: 'reception', name: 'Recepção', floor: 'marble', light: '#e5e7eb', x: 22, w: 6,
      items: [['reception_desk', 3, 2.5], ['neon_sign', 0.2, 2.5, 1], ['sofa', 0.5, 5, 1], ['sofa', 5.5, 5, 3], ['plant', 0.5, 0.5], ['plant', 5.5, 0.5], ['rug', 3, 5]] },
    { type: 'elevator', name: 'Elevadores', floor: 'marble', light: '#94a3b8', x: 28, w: 6,
      items: [['elevator', 0.5, 2, 1], ['elevator', 0.5, 5, 1], ['plant', 5.5, 0.5], ['lamp', 5.5, 6.5], ['rug', 3.5, 3.5, 1]] },
  ],
];

/** Empresa de tecnologia: 9 salas em 2 fileiras com um corredor no meio (34 x 17). Entra-se e sai-se pelos elevadores. */
export function techLayout(): Layout {
  seq = 0;
  const rooms: Room[] = [];
  const furniture: Furniture[] = [];
  const width = 34;
  TECH_ROWS.forEach((row, r) => {
    const z = r * 10;
    for (const spec of row) {
      const door = { offset: Math.floor(spec.w / 2) - 1, width: 2 };
      const doors: Room['doors'] = [{ side: r === 0 ? 's' : 'n', ...door }];
      const windows: Room['windows'] = [];
      if (r === 0) {
        windows.push({ side: 'n', offset: 1, width: 3 });
        if (spec.w >= 10) windows.push({ side: 'n', offset: spec.w - 4, width: 3 });
      }
      if (spec.x === 0) windows.push({ side: 'w', offset: 2, width: 3 });
      if (spec.x + spec.w === width) windows.push({ side: 'e', offset: 2, width: 3 });
      rooms.push({
        id: `room_${spec.type}`, name: spec.name, type: spec.type, x: spec.x, z, w: spec.w, d: RD,
        floor: spec.floor, wallColor: '#30343c', lightColor: spec.light, lightIntensity: 1, doors, windows,
      });
      for (const [t, ix, iz, rot] of spec.items) furniture.push(f(t, spec.x + ix, z + iz, rot ?? 0));
    }
  });
  return { width, depth: 17, rooms, furniture };
}

/** Redação de jornal: 12 salas em 3 fileiras separadas por dois corredores (40 x 27). */
export function newsLayout(): Layout {
  seq = 0;
  const rooms: Room[] = [];
  const furniture: Furniture[] = [];
  GRID.forEach((row, r) => {
    row.forEach((spec, c) => {
      const x = c * RW;
      const z = ROW_Z[r];
      const doors = [] as Room['doors'];
      if (r <= 1) doors.push({ side: 's', offset: 4, width: 2 });
      if (r >= 1) doors.push({ side: 'n', offset: 4, width: 2 });
      if (spec.type === 'reception') doors.push({ side: 's', offset: 4, width: 2 });
      const windows = [] as Room['windows'];
      if (r === 0) windows.push({ side: 'n', offset: 1, width: 3 }, { side: 'n', offset: 6, width: 3 });
      if (c === 0) windows.push({ side: 'w', offset: 2, width: 3 });
      if (c === 3) windows.push({ side: 'e', offset: 2, width: 3 });
      rooms.push({
        id: `room_${spec.type}`,
        name: spec.name,
        type: spec.type,
        x, z, w: RW, d: RD,
        floor: spec.floor,
        wallColor: '#30343c',
        lightColor: spec.light,
        lightIntensity: 1,
        doors, windows,
      });
      furniture.push(...furnish(spec.type, x, z));
    });
  });
  return { width: RW * 4, depth: 27, rooms, furniture };
}
