// Regras de negócio do escritório: criação, economia (dinheiro/XP/nível) e emissão de eventos.
import type { Office, Layout, Brand, OfficeSettings } from '../../shared/types.ts';
import { xpForLevel } from '../../shared/types.ts';
import { defaultBrand, layoutFor, type OfficeTemplate } from '../../shared/defaultLayout.ts';
import { officesRepo } from './db/repos.ts';
import { uid } from './db/database.ts';
import { broadcast, notify } from './realtime/hub.ts';
import { HttpError } from './auth/auth.ts';

export const DEFAULT_FEED = 'https://news.google.com/rss?hl=pt-BR&gl=BR&ceid=BR:pt-419';

export function createOffice(companyName: string, template: OfficeTemplate = 'tech'): Office {
  const office: Office = {
    id: uid(),
    brand: defaultBrand(companyName),
    layout: layoutFor(template),
    stats: { money: 50000, xp: 0, level: 1 },
    settings: { requireApproval: true, autoPipeline: false, pipelineIntervalMin: 30, socialChat: false, feeds: [DEFAULT_FEED] },
    createdAt: Date.now(),
  };
  officesRepo.save(office);
  return office;
}

/** Cria o primeiro escritório quando o banco está vazio. Retorna o escritório criado (ou null se já havia algum). */
export function ensureDefaultOffice(): Office | null {
  if (officesRepo.list().length > 0) return null;
  return createOffice(process.env.DEFAULT_COMPANY?.trim() || 'Empresa Exemplo');
}

export function mustGetOffice(id: string): Office {
  const o = officesRepo.get(id);
  if (!o) throw new HttpError(404, 'Escritório não encontrado.');
  return o;
}

/** Aplica uma alteração, persiste e avisa os clientes. */
export function updateOffice(id: string, mutate: (o: Office) => void): Office {
  const office = mustGetOffice(id);
  mutate(office);
  officesRepo.save(office);
  broadcast(id, { type: 'office.update', office });
  return office;
}

export function patchOffice(id: string, patch: { brand?: Partial<Brand>; settings?: Partial<OfficeSettings> }): Office {
  return updateOffice(id, (o) => {
    if (patch.brand && typeof patch.brand === 'object') {
      const b = patch.brand;
      if (b.companyName !== undefined) {
        const name = String(b.companyName).trim();
        if (!name) throw new HttpError(400, 'O nome da empresa não pode ficar vazio.');
        o.brand.companyName = name.slice(0, 60);
      }
      if (b.logo !== undefined) o.brand.logo = b.logo ? String(b.logo) : null;
      for (const k of ['primary', 'secondary', 'background'] as const) if (typeof b[k] === 'string') o.brand[k] = b[k]!;
      if (b.theme && ['night', 'cyberpunk', 'clean', 'warm'].includes(b.theme)) o.brand.theme = b.theme;
    }
    if (patch.settings && typeof patch.settings === 'object') {
      const s = patch.settings;
      if (typeof s.requireApproval === 'boolean') o.settings.requireApproval = s.requireApproval;
      if (typeof s.autoPipeline === 'boolean') o.settings.autoPipeline = s.autoPipeline;
      if (typeof s.socialChat === 'boolean') o.settings.socialChat = s.socialChat;
      if (typeof s.freeRoam === 'boolean') o.settings.freeRoam = s.freeRoam;
      if (typeof s.cityName === 'string') o.settings.cityName = s.cityName.trim().slice(0, 24);
      if (s.pipelineIntervalMin !== undefined) {
        const n = Number(s.pipelineIntervalMin);
        if (!Number.isFinite(n) || n < 1) throw new HttpError(400, 'O intervalo entre pautas deve ser de pelo menos 1 minuto.');
        o.settings.pipelineIntervalMin = Math.round(n);
      }
      if (Array.isArray(s.feeds)) {
        const feeds = s.feeds.map((f) => String(f).trim()).filter(Boolean);
        for (const f of feeds) { try { new URL(f); } catch { throw new HttpError(400, `URL de feed inválida: "${f}".`); } }
        o.settings.feeds = feeds;
      }
    }
  });
}

function validateLayout(l: any): asserts l is Layout {
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!l || typeof l !== 'object') throw new HttpError(400, 'Layout ausente.');
  if (!num(l.width) || !num(l.depth) || l.width < 4 || l.depth < 4 || l.width > 200 || l.depth > 200) throw new HttpError(400, 'Dimensões do escritório inválidas.');
  if (!Array.isArray(l.rooms) || !Array.isArray(l.furniture)) throw new HttpError(400, 'Layout precisa de "rooms" e "furniture".');
  if (l.rooms.length > 200 || l.furniture.length > 3000) throw new HttpError(400, 'Layout grande demais.');
  const ids = new Set<string>();
  for (const r of l.rooms) {
    if (!r || typeof r.id !== 'string' || !r.id || ids.has(r.id)) throw new HttpError(400, 'Sala com id ausente ou duplicado.');
    ids.add(r.id);
    if (![r.x, r.z, r.w, r.d].every(num) || r.w < 2 || r.d < 2) throw new HttpError(400, `Sala "${r.name ?? r.id}" com tamanho ou posição inválidos (mínimo 2x2).`);
    if (!Array.isArray(r.doors) || !Array.isArray(r.windows)) throw new HttpError(400, `Sala "${r.name ?? r.id}" sem lista de portas/janelas.`);
  }
  for (const f of l.furniture) {
    if (!f || typeof f.id !== 'string' || typeof f.type !== 'string' || !num(f.x) || !num(f.z) || !num(f.rot)) throw new HttpError(400, 'Móvel com dados inválidos.');
  }
}

export function saveLayout(id: string, layout: unknown, cost: unknown): Office {
  validateLayout(layout);
  const c = cost === undefined ? 0 : Number(cost);
  if (!Number.isFinite(c) || c < 0) throw new HttpError(400, 'Custo inválido.');
  return updateOffice(id, (o) => {
    if (o.stats.money < c) throw new HttpError(400, `Dinheiro insuficiente: custa $${c} e o caixa tem $${o.stats.money}.`);
    o.stats.money -= c;
    o.layout = layout;
  });
}

/** Troca o layout inteiro por um modelo pronto. Salas e móveis atuais são substituídos. */
export function applyTemplate(id: string, template: OfficeTemplate): Office {
  return updateOffice(id, (o) => { o.layout = layoutFor(template); });
}

export function addMoney(id: string, amount: number): void {
  updateOffice(id, (o) => { o.stats.money += amount; });
}

export function addXp(id: string, amount: number): void {
  let leveled = 0;
  updateOffice(id, (o) => {
    o.stats.xp += amount;
    while (o.stats.xp >= xpForLevel(o.stats.level)) { o.stats.level++; leveled = o.stats.level; }
  });
  void leveled; // nível continua sendo calculado, mas sem aviso na tela (economia fora da interface)
}
