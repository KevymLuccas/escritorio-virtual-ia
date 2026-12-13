// Garante que os modelos de escritório são utilizáveis: toda mesa/assento é alcançável a partir da recepção.
import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutFor, type OfficeTemplate } from '../../shared/defaultLayout.ts';
import { buildGrid, findPath, assignSpots } from '../../client/src/game/nav.ts';
import type { Agent } from '../../shared/types.ts';

for (const template of ['tech', 'news'] as OfficeTemplate[]) {
  test(`modelo ${template}: assentos de trabalho, reunião e descanso alcançáveis`, () => {
    const layout = layoutFor(template);
    const g = buildGrid(layout);
    const rec = layout.rooms.find((r) => r.type === 'reception')!;
    const start = { x: rec.x + rec.w / 2, z: rec.z + rec.d - 1.5 };
    for (const r of layout.rooms) {
      assert.ok(r.x >= 0 && r.z >= 0 && r.x + r.w <= layout.width && r.z + r.d <= layout.depth, `${r.name} cabe no terreno`);
      for (const status of ['working', 'meeting', 'resting'] as const) {
        // enche a sala: 8 agentes pedindo lugar nela
        const agents = Array.from({ length: 8 }, (_, i) => ({
          id: `a${i}`, createdAt: i, department: r.id, status,
          location: status === 'working' ? { kind: 'desk' } : { kind: 'room', roomId: r.id },
        })) as unknown as Agent[];
        const spots = assignSpots(g, agents);
        for (const a of agents) {
          const s = spots[a.id];
          assert.ok(findPath(g, start.x, start.z, s.x, s.z), `${template}/${r.name}: sem caminho até (${s.x}, ${s.z}) [${status}/${s.kind}]`);
        }
      }
    }
  });
}

test('modelo tech: é menor que o de redação e tem as salas de tecnologia', () => {
  const tech = layoutFor('tech');
  const news = layoutFor('news');
  assert.ok(tech.width * tech.depth < news.width * news.depth * 0.6);
  for (const t of ['dev', 'ai', 'servers', 'design', 'meeting', 'reception', 'cafeteria', 'restroom', 'elevator']) {
    assert.ok(tech.rooms.some((r) => r.type === t), `falta sala ${t}`);
  }
  const seats = (type: string) => assignSpots(buildGrid(tech), Array.from({ length: 12 }, (_, i) => ({
    id: `a${i}`, createdAt: i, department: `room_${type}`, status: 'working', location: { kind: 'desk' },
  })) as unknown as Agent[]);
  assert.equal(Object.values(seats('dev')).filter((s) => s.kind === 'work').length, 6);
  assert.equal(Object.values(seats('ai')).filter((s) => s.kind === 'work').length, 4);
});
