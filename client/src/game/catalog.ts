import type { FurnitureType, RoomType, Furniture } from '../../../shared/types.ts';

export interface FurnitureDef {
  label: string;
  icon: string;
  w: number; // pegada em tiles (rot 0)
  d: number;
  blocks: boolean; // bloqueia caminho
  /** assento relativo ao centro (rot 0); kind define o uso */
  seats?: { x: number; z: number; kind: 'work' | 'rest' | 'meeting' }[];
}

export const CATALOG: Record<FurnitureType, FurnitureDef> = {
  desk: { label: 'Mesa de trabalho', icon: '🖥️', w: 2, d: 1, blocks: true, seats: [{ x: 0, z: 0.85, kind: 'work' }] },
  editing_station: { label: 'Ilha de edição', icon: '🎞️', w: 2, d: 1, blocks: true, seats: [{ x: 0, z: 0.85, kind: 'work' }] },
  reception_desk: { label: 'Balcão de recepção', icon: '🛎️', w: 3, d: 1, blocks: true, seats: [{ x: 0, z: -0.85, kind: 'work' }] },
  chair: { label: 'Cadeira', icon: '🪑', w: 1, d: 1, blocks: false, seats: [{ x: 0, z: 0, kind: 'rest' }] },
  sofa: { label: 'Sofá', icon: '🛋️', w: 2, d: 1, blocks: false, seats: [{ x: -0.45, z: 0.1, kind: 'rest' }, { x: 0.45, z: 0.1, kind: 'rest' }] },
  bed_pod: { label: 'Cápsula de descanso', icon: '🛏️', w: 1, d: 2, blocks: false, seats: [{ x: 0, z: 0, kind: 'rest' }] },
  meeting_table: {
    label: 'Mesa de reunião', icon: '👥', w: 4, d: 1, blocks: true,
    seats: [-1.3, 0, 1.3].flatMap((x) => [{ x, z: -1.35, kind: 'meeting' as const }, { x, z: 1.35, kind: 'meeting' as const }]),
  },
  table: { label: 'Mesa redonda', icon: '⚪', w: 1, d: 1, blocks: true },
  plant: { label: 'Planta', icon: '🪴', w: 1, d: 1, blocks: true },
  coffee_machine: { label: 'Máquina de café', icon: '☕', w: 2, d: 1, blocks: true },
  vending: { label: 'Máquina de snacks', icon: '🥤', w: 1, d: 1, blocks: true },
  server_rack: { label: 'Rack de servidor', icon: '🗄️', w: 1, d: 1, blocks: true },
  camera: { label: 'Câmera de estúdio', icon: '🎥', w: 1, d: 1, blocks: true },
  tv: { label: 'Telão', icon: '📺', w: 2, d: 1, blocks: false },
  bookshelf: { label: 'Estante', icon: '📚', w: 2, d: 1, blocks: true },
  neon_sign: { label: 'Letreiro neon', icon: '💡', w: 2, d: 1, blocks: false },
  arcade: { label: 'Fliperama', icon: '🕹️', w: 1, d: 1, blocks: true },
  lamp: { label: 'Luminária', icon: '🏮', w: 1, d: 1, blocks: true },
  rug: { label: 'Tapete', icon: '🟪', w: 3, d: 2, blocks: false },
  whiteboard: { label: 'Quadro branco', icon: '📋', w: 2, d: 1, blocks: false },
  elevator: { label: 'Elevador', icon: '🛗', w: 2, d: 1, blocks: true },
  toilet: { label: 'Cabine de banheiro', icon: '🚽', w: 1, d: 1, blocks: true },
  sink: { label: 'Pia com espelho', icon: '🚰', w: 2, d: 1, blocks: true },
  fridge: { label: 'Geladeira', icon: '🧊', w: 1, d: 1, blocks: true },
  kitchen_counter: { label: 'Bancada de cozinha', icon: '🍳', w: 3, d: 1, blocks: true },
  water_cooler: { label: 'Bebedouro', icon: '💧', w: 1, d: 1, blocks: true },
};

export interface FloorDef { label: string; a: string; b: string; pattern: 'solid' | 'checker' | 'grid' | 'planks' | 'marble' }
export const FLOORS: Record<string, FloorDef> = {
  carpet_purple: { label: 'Carpete cinza', a: '#44464a', b: '#52555a', pattern: 'checker' },
  carpet_dark: { label: 'Carpete grafite', a: '#2d2d42', b: '#36364e', pattern: 'checker' },
  tech_grid: { label: 'Grade tech', a: '#14171c', b: '#8a94a3', pattern: 'grid' },
  metal: { label: 'Metal', a: '#2a3342', b: '#52627a', pattern: 'grid' },
  wood_dark: { label: 'Madeira escura', a: '#4a322b', b: '#5c4037', pattern: 'planks' },
  wood_light: { label: 'Madeira clara', a: '#6b4b34', b: '#7c5a40', pattern: 'planks' },
  marble: { label: 'Mármore negro', a: '#292a2d', b: '#72767e', pattern: 'marble' },
  studio: { label: 'Estúdio', a: '#22222c', b: '#2c2c38', pattern: 'solid' },
  tile: { label: 'Azulejo', a: '#27344a', b: '#33435c', pattern: 'checker' },
  concrete: { label: 'Concreto', a: '#2a2a30', b: '#313138', pattern: 'solid' },
};

export const ROOM_TYPES: Record<RoomType, { label: string; icon: string; floor: string; light: string }> = {
  dev: { label: 'Desenvolvimento', icon: '💻', floor: 'tech_grid', light: '#22d3ee' },
  ai: { label: 'Laboratório de IA', icon: '🧠', floor: 'carpet_purple', light: '#f5b942' },
  design: { label: 'Produto & Design', icon: '🎨', floor: 'carpet_dark', light: '#f472b6' },
  reception: { label: 'Recepção', icon: '🛎️', floor: 'marble', light: '#f5b942' },
  newsroom: { label: 'Redação', icon: '📰', floor: 'carpet_purple', light: '#f5b942' },
  tech: { label: 'Tecnologia', icon: '🖥️', floor: 'tech_grid', light: '#22d3ee' },
  studio: { label: 'Estúdio', icon: '🎙️', floor: 'studio', light: '#ef4444' },
  sports: { label: 'Esportes', icon: '⚽', floor: 'carpet_dark', light: '#f97316' },
  entertainment: { label: 'Entretenimento', icon: '🎬', floor: 'carpet_dark', light: '#ec4899' },
  economy: { label: 'Economia', icon: '📈', floor: 'carpet_dark', light: '#34d399' },
  meeting: { label: 'Reuniões', icon: '👥', floor: 'wood_dark', light: '#fde68a' },
  editing: { label: 'Edição', icon: '🎞️', floor: 'carpet_purple', light: '#f472b6' },
  cafeteria: { label: 'Cafeteria', icon: '☕', floor: 'wood_light', light: '#fbbf24' },
  lounge: { label: 'Descanso', icon: '🛋️', floor: 'wood_dark', light: '#94a3b8' },
  servers: { label: 'Servidores', icon: '🗄️', floor: 'metal', light: '#3b82f6' },
  elevator: { label: 'Hall dos elevadores', icon: '🛗', floor: 'marble', light: '#93c5fd' },
  restroom: { label: 'Banheiros', icon: '🚻', floor: 'tile', light: '#38bdf8' },
  kitchen: { label: 'Copa e cozinha', icon: '🍽️', floor: 'wood_light', light: '#fbbf24' },
  generic: { label: 'Sala livre', icon: '⬛', floor: 'concrete', light: '#f5b942' },
};

/** Rotaciona um deslocamento local (rot em passos de 90°). */
export function rotOffset(x: number, z: number, rot: number): [number, number] {
  const r = ((rot % 4) + 4) % 4;
  if (r === 0) return [x, z];
  if (r === 1) return [z, -x];
  if (r === 2) return [-x, -z];
  return [-z, x];
}

/** Tiles ocupados por um móvel. */
export function footprint(f: Furniture): { x0: number; z0: number; x1: number; z1: number } {
  const def = CATALOG[f.type];
  const odd = f.rot % 2 === 1;
  const w = odd ? def.d : def.w;
  const d = odd ? def.w : def.d;
  const e = 1e-3;
  return {
    x0: Math.floor(f.x - w / 2 + e), x1: Math.ceil(f.x + w / 2 - e) - 1,
    z0: Math.floor(f.z - d / 2 + e), z1: Math.ceil(f.z + d / 2 - e) - 1,
  };
}

export const uid = () => Math.random().toString(36).slice(2, 10);
