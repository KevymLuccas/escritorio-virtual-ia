import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

// pasta de dados isolada: os testes nunca tocam o banco real
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'office-test-'));
process.env.SECRET_KEY = 'chave-de-teste';

const { encryptSecret, decryptSecret } = await import('../src/agents/secrets.ts');
const { parseRss, decodeEntities, topicFeedUrl } = await import('../src/newsroom/feeds.ts');
const { extractReply } = await import('../src/agents/adapters/webhook.ts');
const { cleanEvent, appearanceFor, consumeRate, matchRoom, RATE_LIMIT_PER_MIN } = await import('../src/ingest/ingest.ts');
const { externalHealth, externalAdapter, EXTERNAL_CHAT_ERROR } = await import('../src/agents/adapters/external.ts');
const { defaultLayout, newsLayout } = await import('../../shared/defaultLayout.ts');

test('segredos: cifra e decifra, sem expor o texto', () => {
  const enc = encryptSecret('chave-teste-123');
  assert.ok(!enc.includes('chave-teste-123'));
  assert.equal(decryptSecret(enc), 'chave-teste-123');
  assert.notEqual(encryptSecret('chave-teste-123'), enc, 'IV aleatório gera cifras diferentes');
});

test('segredos: adulteração é detectada', () => {
  const parts = encryptSecret('abc').split(':');
  parts[3] = Buffer.from('zzz').toString('base64');
  assert.throws(() => decryptSecret(parts.join(':')));
  assert.throws(() => decryptSecret('lixo'));
});

test('RSS: itens com CDATA, entidades, source e imagem', () => {
  const xml = `<?xml version="1.0"?><rss><channel><title>Canal &amp; Cia</title>
    <item><title><![CDATA[Bolsa sobe 2% — recorde]]></title><link>https://ex.com/a?x=1&amp;y=2</link>
      <source url="https://ex.com">Portal Ex</source>
      <description>&lt;p&gt;Texto &lt;b&gt;rico&lt;/b&gt; aqui&lt;/p&gt;</description>
      <enclosure url="https://ex.com/img.jpg" type="image/jpeg" length="1"/></item>
    <item><title>Sem imagem &#233;</title><link>https://ex.com/b</link>
      <media:content url="https://ex.com/m.png" medium="image"/></item>
    <item><title></title><link>https://ex.com/vazio</link></item>
  </channel></rss>`;
  const items = parseRss(xml);
  assert.equal(items.length, 2, 'item sem título é descartado');
  assert.deepEqual(items[0], {
    title: 'Bolsa sobe 2% — recorde', link: 'https://ex.com/a?x=1&y=2', source: 'Portal Ex',
    description: 'Texto rico aqui', imageUrl: 'https://ex.com/img.jpg',
  });
  assert.equal(items[1].title, 'Sem imagem é');
  assert.equal(items[1].source, 'Canal & Cia', 'usa o título do canal quando não há <source>');
  assert.equal(items[1].imageUrl, 'https://ex.com/m.png');
});

test('RSS: Atom e entrada inválida', () => {
  const atom = '<feed><title>F</title><entry><title>T</title><link href="https://ex.com/e"/><summary>S</summary></entry></feed>';
  assert.deepEqual(parseRss(atom).map((i) => [i.title, i.link, i.description]), [['T', 'https://ex.com/e', 'S']]);
  assert.deepEqual(parseRss('<html>não é feed</html>'), []);
  assert.equal(decodeEntities('a &amp; b &#x41; &desconhecida;'), 'a & b A &desconhecida;');
  assert.ok(topicFeedUrl('futebol & copa').includes('q=futebol%20%26%20copa'));
});

test('webhook: formatos de resposta aceitos', () => {
  assert.equal(extractReply({ reply: ' oi ' }), 'oi');
  assert.equal(extractReply({ text: 'a' }), 'a');
  assert.equal(extractReply({ output: 'b' }), 'b');
  assert.equal(extractReply({ message: { text: 'c' } }), 'c');
  assert.equal(extractReply([{ output: 'n8n' }]), 'n8n');
  assert.equal(extractReply('puro'), 'puro');
  assert.equal(extractReply({ outro: 1 }), '');
});

test('ingestão: validação e limites de tamanho', () => {
  const ev = cleanEvent({ agent: '  Ana  ', status: 'writing', progress: 7, task: 'x'.repeat(500), say: 'y'.repeat(900), memory: 'z'.repeat(900) });
  assert.equal(ev.agent, 'Ana');
  assert.equal(ev.progress, 1);
  assert.equal(ev.task!.length, 200);
  assert.equal(ev.say!.length, 600);
  assert.equal(ev.memory!.length, 600);
  assert.equal(cleanEvent({ agent: 'n'.repeat(100) }).agent.length, 60);
  assert.throws(() => cleanEvent({ status: 'idle' }), /"agent"/);
  assert.throws(() => cleanEvent({ agent: 'A', status: 'dançando' }), /Status inválido/);
  assert.throws(() => cleanEvent({ agent: 'A', progress: 'abc' }), /progress/);
  assert.throws(() => cleanEvent('texto'), /objeto JSON/);
});

test('ingestão: aparência determinística e variada, sala por id/nome/tipo', () => {
  assert.deepEqual(appearanceFor('Ana'), appearanceFor('  ana '));
  const distinct = new Set(['Ana', 'Bruno', 'Carla', 'Diego', 'Eva', 'Fábio'].map((n) => JSON.stringify(appearanceFor(n))));
  assert.ok(distinct.size >= 5, 'nomes diferentes devem gerar aparências diferentes');
  const techOffice = { layout: defaultLayout() } as any;
  assert.equal(techOffice.layout.rooms.length, 9);
  assert.equal(matchRoom(techOffice, 'tech'), 'room_dev', 'apelido tech → dev no modelo de tecnologia');
  assert.equal(matchRoom(techOffice, 'IA'), 'room_ai');
  assert.equal(matchRoom(techOffice, 'devops'), 'room_servers');
  const office = { layout: newsLayout() } as any;
  assert.equal(office.layout.rooms.length, 12);
  const tech = office.layout.rooms.find((r: any) => r.type === 'tech');
  assert.equal(matchRoom(office, 'tech'), tech.id);
  assert.equal(matchRoom(office, tech.id), tech.id);
  assert.equal(matchRoom(office, tech.name.toUpperCase()), tech.id);
  assert.equal(matchRoom(office, 'sala que não existe'), null);
  assert.equal(matchRoom(office, undefined), null);
});

test('ingestão: limite de taxa por token', () => {
  const now = 1_000_000;
  assert.equal(consumeRate('t1', RATE_LIMIT_PER_MIN, now), true);
  assert.equal(consumeRate('t1', 1, now + 1000), false);
  assert.equal(consumeRate('t2', 1, now + 1000), true, 'outro token tem a própria janela');
  assert.equal(consumeRate('t1', 1, now + 60_000), true, 'janela nova após 1 minuto');
});

test('external: saúde vem só do último sinal; chat é recusado', async () => {
  const now = Date.now();
  assert.deepEqual([externalHealth(0, now).ok, externalHealth(0, now).detail], [false, 'Aguardando o primeiro sinal do agente']);
  assert.match(externalHealth(now - 1000, now).detail, /^Reportando atividade \(último sinal \d\d:\d\d\)$/);
  assert.equal(externalHealth(now - 1000, now).ok, true);
  const stale = externalHealth(now - 11 * 60000, now);
  assert.equal(stale.ok, false);
  assert.match(stale.detail, /^Sem sinal desde \d\d:\d\d$/);
  const adapter = externalAdapter({ agentName: 'A', agentRole: 'R', model: '', baseUrl: '', secret: null });
  await assert.rejects(() => adapter.chat('s', []), { message: EXTERNAL_CHAT_ERROR });
});
