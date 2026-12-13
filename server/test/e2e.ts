// Teste ponta a ponta contra um servidor em execução (modo local). Uso: npm run e2e
// Cria agentes de teste, percorre a redação inteira e APAGA tudo o que criou ao final.
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { HIRE_COST, STORY_REWARD } from '../../shared/types.ts';

const BASE = process.env.E2E_BASE || 'http://localhost:8787';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api(method: string, path: string, body?: unknown, token?: string): Promise<{ status: number; data: any }> {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch { /* texto */ }
  return { status: res.status, data };
}
const ok = (name: string, detail = '') => console.log(`  ok  ${name}${detail ? ` — ${detail}` : ''}`);

const created: string[] = [];
let officeId = '';
let tempOffice = '';

try {
  const session = await api('GET', '/session');
  assert.equal(session.status, 200);
  assert.equal(session.data.role, 'admin');
  ok('session', JSON.stringify(session.data));

  const offices = await api('GET', '/offices');
  officeId = offices.data[0].id;
  const money0 = offices.data[0].stats.money;
  const room = offices.data[0].layout.rooms[0].id;
  ok('offices', `${offices.data.length} escritório(s), ${offices.data[0].layout.rooms.length} salas, caixa $${money0}`);

  // WebSocket
  const events: any[] = [];
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/ws?office=${officeId}`);
  ws.on('message', (d) => events.push(JSON.parse(String(d))));
  await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  await sleep(200);
  assert.equal(events[0]?.type, 'hello');
  ok('ws hello', JSON.stringify(events[0]));

  const base = {
    role: 'Repórter', department: room, duties: ['research', 'verify', 'write', 'edit', 'media', 'publish'],
    appearance: { skin: '#e0ac84', hair: 'short', hairColor: '#222222', top: '#6d28d9', bottom: '#111827', accessory: 'none', uniform: false, build: 'regular' },
    permissions: { canPublish: false, canChatWithAgents: true, canUseWeb: true },
  };

  // validações
  const bad = await api('POST', `/offices/${officeId}/agents`, { ...base, name: '', connection: { provider: 'demo', model: '', baseUrl: '', secretEnv: '' } });
  assert.equal(bad.status, 400);
  ok('validação de agente', bad.data.error);

  // agente demo
  const demo = await api('POST', `/offices/${officeId}/agents`, { ...base, name: 'E2E Demo', connection: { provider: 'demo', model: '', baseUrl: '', secretEnv: '', secret: 'nao-deve-vazar' } });
  assert.equal(demo.status, 201, JSON.stringify(demo.data));
  created.push(demo.data.id);
  assert.equal(demo.data.health.ok, true);
  assert.equal(demo.data.status, 'idle');
  assert.equal(demo.data.connection.hasSecret, true);
  assert.ok(!JSON.stringify(demo.data).includes('nao-deve-vazar'), 'segredo vazou na resposta');
  ok('criar agente demo', `health="${demo.data.health.detail}", hasSecret=true, segredo não retornado`);

  const afterHire = (await api('GET', `/offices/${officeId}`)).data.stats.money;
  assert.equal(afterHire, money0 - HIRE_COST);
  ok('contratação debitou HIRE_COST', `$${money0} → $${afterHire}`);

  // agentes sem credencial
  for (const [provider, model] of [['anthropic', ''], ['openai', 'gpt-4o-mini'], ['ollama', 'modelo-inexistente-e2e'], ['webhook', '']]) {
    const r = await api('POST', `/offices/${officeId}/agents`, { ...base, duties: [], name: `E2E ${provider}`, connection: { provider, model, baseUrl: '', secretEnv: '' } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    created.push(r.data.id);
    assert.equal(r.data.health.ok, false);
    assert.equal(r.data.status, 'offline');
    ok(`${provider} sem credencial → offline`, r.data.health.detail);
  }
  const envAgent = await api('PATCH', `/agents/${created[1]}`, { connection: { provider: 'anthropic', model: '', baseUrl: '', secretEnv: 'VARIAVEL_QUE_NAO_EXISTE' } });
  assert.equal(envAgent.data.health.ok, false);
  ok('secretEnv ausente', envAgent.data.health.detail);

  const test = await api('POST', `/agents/${demo.data.id}/test`);
  assert.equal(test.data.ok, true);
  ok('test', test.data.detail);

  // PATCH sem secret preserva o existente
  const patched = await api('PATCH', `/agents/${demo.data.id}`, { personality: 'Curioso e direto', connection: { provider: 'demo', model: '', baseUrl: '', secretEnv: '' } });
  assert.equal(patched.data.connection.hasSecret, true);
  assert.equal(patched.data.personality, 'Curioso e direto');
  ok('PATCH preserva segredo');

  // chat
  const chat = await api('POST', `/agents/${demo.data.id}/chat`, { text: 'Olá, tudo bem?' });
  assert.equal(chat.status, 200, JSON.stringify(chat.data));
  assert.equal(chat.data.reply.simulated, true);
  ok('chat', chat.data.reply.text);
  const offlineChat = await api('POST', `/agents/${created[1]}/chat`, { text: 'oi' });
  assert.equal(offlineChat.status, 409);
  ok('chat com agente offline → 409', offlineChat.data.error);

  // redação completa
  const story = await api('POST', `/offices/${officeId}/stories`, {});
  assert.equal(story.status, 201);
  let s = story.data;
  const seenStages = new Set<string>([s.stage]);
  const seenStatus = new Set<string>();
  for (let i = 0; i < 90 && !['approval', 'error'].includes(s.stage); i++) {
    await sleep(1000);
    s = (await api('GET', `/offices/${officeId}/stories`)).data.find((x: any) => x.id === story.data.id);
    seenStages.add(s.stage);
    const a = (await api('GET', `/offices/${officeId}/agents`)).data.find((x: any) => x.id === demo.data.id);
    seenStatus.add(a.status);
  }
  assert.equal(s.stage, 'approval', `parou em ${s.stage}: ${s.waitingFor}`);
  assert.equal(s.steps.length, 6);
  assert.ok(s.sourceUrl.startsWith('http'), 'pauta sem link real');
  assert.equal(s.simulated, true);
  ok('pipeline até approval', `etapas: ${[...seenStages].join(' → ')}`);
  ok('pauta real do feed', `"${s.title}" (${s.sourceName}) ${s.sourceUrl.slice(0, 60)}…`);
  ok('status do agente durante o trabalho', [...seenStatus].join(', '));

  const edit = await api('PATCH', `/stories/${s.id}`, { caption: 'Legenda editada' });
  assert.equal(edit.data.caption, 'Legenda editada');
  const badApprove = await api('POST', `/stories/${s.id}/approve`, { platforms: [] });
  assert.equal(badApprove.status, 400);

  // plataforma não configurada: não finge sucesso
  const fb = await api('POST', `/stories/${s.id}/approve`, { platforms: ['facebook'] });
  assert.equal(fb.data.stage, 'approval');
  assert.equal(fb.data.results[0].ok, false);
  ok('facebook sem credencial não publica', fb.data.results[0].detail);

  const moneyBefore = (await api('GET', `/offices/${officeId}`)).data.stats.money;
  const approved = await api('POST', `/stories/${s.id}/approve`, { platforms: ['internal'] });
  assert.equal(approved.data.stage, 'published', JSON.stringify(approved.data.results));
  const moneyAfter = (await api('GET', `/offices/${officeId}`)).data.stats.money;
  assert.equal(moneyAfter, moneyBefore + STORY_REWARD);
  ok('approve internal → published', `caixa $${moneyBefore} → $${moneyAfter}`);

  // agendamento
  const s2 = (await api('POST', `/offices/${officeId}/stories`, { topic: 'tecnologia' })).data;
  const rej = await api('POST', `/stories/${s2.id}/reject`);
  assert.equal(rej.data.stage, 'rejected');
  ok('reject');

  // reunião
  const demo2 = await api('POST', `/offices/${officeId}/agents`, { ...base, duties: [], name: 'E2E Demo 2', connection: { provider: 'demo', model: '', baseUrl: '', secretEnv: '' } });
  created.push(demo2.data.id);
  await sleep(2500); // deixa a etapa rejeitada liberar o agente
  let meeting = await api('POST', `/offices/${officeId}/meetings`, { topic: 'Pauta da semana', agentIds: [demo.data.id, demo2.data.id] });
  for (let i = 0; i < 10 && meeting.status === 409; i++) { await sleep(1500); meeting = await api('POST', `/offices/${officeId}/meetings`, { topic: 'Pauta da semana', agentIds: [demo.data.id, demo2.data.id] }); }
  assert.equal(meeting.status, 201, JSON.stringify(meeting.data));
  await sleep(1000);
  const inMeeting = (await api('GET', `/offices/${officeId}/agents`)).data.find((x: any) => x.id === demo.data.id);
  assert.equal(inMeeting.status, 'meeting');
  assert.equal(inMeeting.location.kind, 'room');
  let conv: any;
  for (let i = 0; i < 40; i++) { await sleep(1000); conv = (await api('GET', `/conversations/${meeting.data.id}`)).data; if (!conv.active) break; }
  assert.equal(conv.active, false);
  assert.equal(conv.messages.length, 4);
  ok('reunião', `${conv.messages.length} falas, sala ${inMeeting.location.roomId}`);

  const detail = await api('GET', `/agents/${demo.data.id}/detail`);
  assert.ok(detail.data.memories.some((m: any) => m.kind === 'task'));
  assert.ok(detail.data.memories.some((m: any) => m.kind === 'meeting'));
  assert.ok(detail.data.memories.some((m: any) => m.kind === 'chat'));
  assert.ok(detail.data.activities.length > 3);
  ok('detail', `${detail.data.memories.length} memórias, ${detail.data.activities.length} atividades, ${detail.data.conversations.length} conversas`);

  const platforms = await api('GET', `/offices/${officeId}/platforms`);
  ok('platforms', platforms.data.map((p: any) => `${p.platform}:${p.configured ? 'ok' : `falta ${p.missing.join('+')}`}`).join(' | '));
  const report = await api('GET', `/offices/${officeId}/report`);
  assert.ok(report.data.publishedTotal >= 1);
  ok('report', `publicadas=${report.data.publishedTotal}, estágios=${JSON.stringify(report.data.storiesByStage)}, erros=${report.data.errors.length}`);

  // layout
  const office = (await api('GET', `/offices/${officeId}`)).data;
  const tooExpensive = await api('PUT', `/offices/${officeId}/layout`, { layout: office.layout, cost: 99999999 });
  assert.equal(tooExpensive.status, 400);
  const paid = await api('PUT', `/offices/${officeId}/layout`, { layout: office.layout, cost: 100 });
  assert.equal(paid.data.stats.money, office.stats.money - 100);
  ok('layout PUT', `debitou $100; sem saldo → "${tooExpensive.data.error}"`);

  // ---------- ingestão: agentes externos reportam a própria atividade ----------
  const ing = async (body: unknown, token: string) => {
    const res = await fetch(`${BASE}/api/ingest`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json() as any };
  };
  const tok = (await api('GET', `/offices/${officeId}/ingest-token`)).data.token;
  assert.equal((await api('GET', `/offices/${officeId}/ingest-token`)).data.token, tok, 'GET deve ser estável');
  assert.equal((await ing({ agent: 'X' }, 'token-errado')).status, 401);
  assert.equal((await api('GET', `/offices/${officeId}/agents`, undefined, tok)).data.length >= 0, true); // modo local: token desconhecido = admin local
  const n0 = events.length;
  const first = await ing({ agent: 'E2E Externo', role: 'Repórter de campo', department: 'tech', status: 'researching', task: 'Apurando pauta externa', progress: 0.3 }, tok);
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.ok, true);
  const extId = first.data.agents[0].id;
  created.push(extId);
  let ext = (await api('GET', `/offices/${officeId}/agents`)).data.find((x: any) => x.id === extId);
  assert.equal(ext.connection.provider, 'external');
  assert.equal(ext.status, 'researching');
  assert.equal(ext.taskLabel, 'Apurando pauta externa');
  assert.equal(ext.progress, 0.3);
  assert.equal(ext.health.ok, true);
  assert.match(ext.health.detail, /^Reportando atividade \(último sinal \d\d:\d\d\)$/);
  const techRoom = office.layout.rooms.find((r: any) => r.type === 'tech');
  if (techRoom) assert.equal(ext.department, techRoom.id);
  ok('ingest cria agente external', `${ext.name} / ${ext.role} / sala ${ext.department} / "${ext.health.detail}"`);

  const batch = await ing({ events: [
    { agent: 'e2e externo', status: 'meeting', say: 'Trago a apuração de hoje.', memory: 'A fonte confirmou os dados.' },
    { agent: 'E2E Colega', status: 'meeting', say: 'Ótimo, vamos fechar.', to: 'E2E Externo' },
  ] }, tok);
  assert.equal(batch.status, 200, JSON.stringify(batch.data));
  assert.equal(batch.data.agents.length, 2);
  assert.equal(batch.data.agents[0].id, extId, 'nome sem diferenciar maiúsculas');
  created.push(batch.data.agents[1].id);
  ext = (await api('GET', `/offices/${officeId}/agents`)).data.find((x: any) => x.id === extId);
  assert.equal(ext.status, 'meeting');
  assert.deepEqual(ext.location, { kind: 'room', roomId: office.layout.rooms.find((r: any) => r.type === 'meeting').id });
  const done = await ing({ agent: 'E2E Externo', status: 'writing', task: 'Escrevendo' }, tok);
  assert.equal(done.status, 200);
  await ing({ agent: 'E2E Externo', status: 'idle' }, tok);
  ext = (await api('GET', `/offices/${officeId}/agents`)).data.find((x: any) => x.id === extId);
  assert.equal(ext.status, 'idle');
  assert.equal(ext.tasksDone, 1);
  assert.deepEqual(ext.location, { kind: 'desk' });
  const extDetail = (await api('GET', `/agents/${extId}/detail`)).data;
  assert.ok(extDetail.memories.some((m: any) => m.kind === 'fact' && m.content === 'A fonte confirmou os dados.'));
  assert.ok(extDetail.activities.length >= 4);
  assert.equal(extDetail.conversations.length, 2);
  const solo = extDetail.conversations.find((c: any) => c.title === 'Atividade de E2E Externo');
  const soloMsgs = (await api('GET', `/conversations/${solo.id}`)).data.messages;
  assert.equal(soloMsgs[0].text, 'Trago a apuração de hoje.');
  assert.equal(soloMsgs[0].simulated, false);
  const newTypes = new Set(events.slice(n0).map((x) => x.type));
  for (const t of ['agent.update', 'conversation.update', 'conversation.message']) assert.ok(newTypes.has(t), `ingest não emitiu ${t}`);
  ok('ingest status/fala/memória', `meeting→sala de reuniões, tasksDone=${ext.tasksDone}, ${extDetail.activities.length} atividades, conversas: ${extDetail.conversations.map((c: any) => c.title).join(' | ')}`);

  const conflict = await ing({ agent: 'E2E Demo', status: 'idle' }, tok);
  assert.equal(conflict.status, 409);
  ok('ingest não altera agente interno → 409', conflict.data.error);
  const badStatus = await ing({ agent: 'E2E Externo', status: 'voando' }, tok);
  assert.equal(badStatus.status, 400);
  assert.equal((await ing({ status: 'idle' }, tok)).status, 400);
  assert.equal((await ing({ events: Array.from({ length: 51 }, () => ({ agent: 'E2E Externo' })) }, tok)).status, 400);
  ok('ingest validação', badStatus.data.error);

  const extChat = await api('POST', `/agents/${extId}/chat`, { text: 'oi' });
  assert.equal(extChat.status, 409);
  const extMeeting = await api('POST', `/offices/${officeId}/meetings`, { topic: 'x', agentIds: [extId, demo.data.id] });
  assert.equal(extMeeting.status, 409);
  ok('external não aceita chat nem reunião', `${extChat.data.error} | ${extMeeting.data.error}`);

  if (process.env.E2E_INGEST_TIMEOUT_S) {
    await sleep(Number(process.env.E2E_INGEST_TIMEOUT_S) * 1000 + 5000);
    ext = (await api('GET', `/offices/${officeId}/agents`)).data.find((x: any) => x.id === extId);
    assert.equal(ext.status, 'offline');
    assert.equal(ext.health.ok, false);
    assert.match(ext.health.detail, /^Sem sinal desde \d\d:\d\d$/);
    const closed = (await api('GET', `/conversations/${solo.id}`)).data;
    assert.equal(closed.active, false);
    ok('timeout de sinal → offline', ext.health.detail);
    const back = await ing({ agent: 'E2E Externo', task: 'Voltei' }, tok);
    assert.equal(back.status, 200);
    ext = (await api('GET', `/offices/${officeId}/agents`)).data.find((x: any) => x.id === extId);
    assert.equal(ext.status, 'working');
    assert.equal(ext.health.ok, true);
    ok('novo sinal traz o agente de volta', `${ext.status} / ${ext.health.detail}`);
  }

  const rotated = (await api('POST', `/offices/${officeId}/ingest-token`)).data.token;
  assert.notEqual(rotated, tok);
  assert.equal((await ing({ agent: 'E2E Externo', status: 'idle' }, tok)).status, 401);
  assert.equal((await ing({ agent: 'E2E Externo', status: 'idle' }, rotated)).status, 200);
  ok('rotação invalida o token anterior');

  let limited = 0;
  for (let i = 0; i < 8 && !limited; i++) {
    const r = await ing({ events: Array.from({ length: 50 }, () => ({ agent: 'E2E Externo', progress: 0.5 })) }, rotated);
    if (r.status === 429) limited = i + 1;
  }
  assert.ok(limited > 0, 'rate limit não disparou');
  ok('rate limit → 429', `na ${limited}ª chamada de 50 eventos`);

  // viewer
  const share = await api('POST', `/offices/${officeId}/share`);
  assert.equal((await api('GET', `/offices/${officeId}/ingest-token`, undefined, share.data.token)).status, 403, 'viewer não pode ver o token de ingestão');
  assert.equal((await ing({ agent: 'E2E Externo' }, share.data.token)).status, 401, 'token de sessão não vale para ingestão');
  const vSession = await api('GET', '/session', undefined, share.data.token);
  assert.deepEqual(vSession.data, { role: 'viewer', authRequired: false, officeId });
  const vWrite = await api('POST', `/offices/${officeId}/stories`, {}, share.data.token);
  assert.equal(vWrite.status, 403);
  const other = await api('POST', '/offices', { companyName: 'E2E Temp' });
  tempOffice = other.data.id;
  assert.equal(other.data.layout.rooms.length, 9, 'escritório novo nasce no modelo tech');
  const asNews = await api('POST', `/offices/${tempOffice}/template`, { template: 'news' });
  assert.equal(asNews.data.layout.rooms.length, 12);
  assert.equal((await api('POST', `/offices/${tempOffice}/template`, { template: 'x' })).status, 400);
  const vOther = await api('GET', `/offices/${tempOffice}`, undefined, share.data.token);
  assert.equal(vOther.status, 403);
  const brand = await api('PATCH', `/offices/${tempOffice}`, { brand: { companyName: 'Outra Marca', primary: '#00ff88' }, settings: { socialChat: true } });
  assert.equal(brand.data.brand.companyName, 'Outra Marca');
  assert.equal(brand.data.settings.socialChat, true);
  ok('viewer somente leitura + multi-escritório + marca', `escrita=403, outro escritório=403`);

  const types = new Set(events.map((e) => e.type));
  for (const t of ['hello', 'agent.update', 'office.update', 'story.update', 'conversation.update', 'conversation.message', 'notification']) assert.ok(types.has(t), `evento WS ausente: ${t}`);
  ok('eventos WebSocket', `${events.length} eventos: ${[...types].join(', ')}`);
  ws.close();
  console.log('\nE2E: TUDO OK');
} catch (e) {
  console.error('\nE2E FALHOU:', e);
  process.exitCode = 1;
} finally {
  // limpeza: remove tudo o que o teste criou
  for (let i = 0; i < 20; i++) {
    const left: string[] = [];
    for (const id of created) { const r = await api('DELETE', `/agents/${id}`); if (r.status === 409) left.push(id); }
    created.length = 0; created.push(...left);
    if (!left.length) break;
    await sleep(1500);
  }
  if (tempOffice) await api('DELETE', `/offices/${tempOffice}`);
  console.log(`limpeza: agentes restantes=${created.length}`);
  setTimeout(() => process.exit(), 200);
}
