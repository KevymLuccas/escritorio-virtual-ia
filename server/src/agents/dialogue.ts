// Conversas reais entre agentes: bate-papo social e reuniões. Cada fala é uma chamada à IA do agente.
import type { Agent, Conversation, Office, RoomType } from '../../../shared/types.ts';
import { conversationsRepo } from '../db/repos.ts';
import { broadcast } from '../realtime/hub.ts';
import { HttpError } from '../auth/auth.ts';
import { errText } from '../logs.ts';
import { mustGetOffice } from '../offices.ts';
import {
  addMemory, ask, bumpRelationship, claim, getAgent, isFree, release, setState, touch,
} from './manager.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function roomOfType(office: Office, types: RoomType[]): string | null {
  for (const t of types) {
    const r = office.layout.rooms.find((x) => x.type === t);
    if (r) return r.id;
  }
  return null;
}

interface DialogueOptions {
  officeId: string;
  kind: Conversation['kind'];
  title: string;
  topic: string;
  participants: Agent[]; // já reservados (claim)
  rounds: number;
  status: 'talking' | 'meeting';
  roomId: string | null;
  conversation: Conversation;
}

/** Conduz a conversa: cada participante fala `rounds` vezes, com eventos em tempo real. */
async function runDialogue(o: DialogueOptions): Promise<void> {
  const conv = o.conversation;
  const transcript: { name: string; text: string }[] = [];
  const label = o.status === 'meeting' ? `Reunião: ${o.topic}` : `Conversando com ${o.participants.length === 2 ? '' : 'a equipe'}`;
  try {
    for (const a of o.participants) {
      const others = o.participants.filter((p) => p.id !== a.id).map((p) => p.name).join(', ');
      setState(a, {
        status: o.status, progress: 0,
        taskLabel: o.status === 'meeting' ? label.slice(0, 120) : `Conversando com ${others}`,
        location: o.roomId ? { kind: 'room', roomId: o.roomId } : { kind: 'desk' },
      });
    }
    await wait(4000); // tempo para os personagens caminharem até a sala

    const total = o.rounds * o.participants.length;
    let spoken = 0;
    for (let round = 0; round < o.rounds; round++) {
      for (const a of o.participants) {
        if (!getAgent(a.id) || a.status === 'problem') continue; // removido ou falhou numa fala anterior
        const others = o.participants.filter((p) => p.id !== a.id).map((p) => `${p.name} (${p.role})`).join(', ');
        const context = o.status === 'meeting'
          ? `Você está em uma reunião de trabalho com ${others}. Pauta: ${o.topic}.`
          : `Você está em uma pausa conversando informalmente com ${others}. Assunto: ${o.topic}.`;
        const said = transcript.length
          ? `Conversa até agora:\n${transcript.map((t) => `${t.name}: ${t.text}`).join('\n')}\n\n`
          : 'Você abre a conversa.\n\n';
        try {
          const res = await ask(a, [{
            role: 'user',
            content: `${said}É a sua vez de falar, ${a.name}. Responda apenas com a sua fala, em no máximo 3 frases, sem prefixar seu nome.`,
          }], { kind: 'talk' }, context);
          const text = res.text.replace(new RegExp(`^${a.name}\\s*:\\s*`, 'i'), '').trim();
          transcript.push({ name: a.name, text });
          const message = conversationsRepo.addMessage(conv.id, a.id, a.name, text, res.simulated);
          broadcast(o.officeId, { type: 'conversation.message', message });
        } catch { /* ask() já registrou o erro e marcou o agente; a conversa segue com os demais */ }
        spoken++;
        for (const p of o.participants) if (p.status === o.status) { p.progress = spoken / total; touch(p); }
      }
    }

    // memória: resumo feito por um participante (ou trecho, se a IA falhar)
    if (transcript.length) {
      const full = transcript.map((t) => `${t.name}: ${t.text}`).join('\n');
      let summary = full.slice(0, 500);
      const summarizer = o.participants.find((p) => getAgent(p.id) && p.status !== 'problem');
      if (summarizer && o.status === 'meeting') {
        try {
          const res = await ask(summarizer, [{ role: 'user', content: `Resuma em até 3 frases as decisões e pontos principais desta reunião:\n\n${full}` }], { kind: 'summary' });
          summary = res.text.slice(0, 600);
        } catch { /* mantém o trecho */ }
      }
      const kindLabel = o.status === 'meeting' ? `Reunião sobre "${o.topic}"` : 'Conversa informal';
      for (const a of o.participants) {
        const others = o.participants.filter((p) => p.id !== a.id).map((p) => p.name).join(', ');
        addMemory(a, o.status === 'meeting' ? 'meeting' : 'chat', `${kindLabel} com ${others}. ${summary}`);
      }
      for (let i = 0; i < o.participants.length; i++) for (let j = i + 1; j < o.participants.length; j++) {
        bumpRelationship(o.participants[i], o.participants[j]);
      }
    }
  } finally {
    conversationsRepo.setActive(conv.id, false);
    broadcast(o.officeId, { type: 'conversation.update', conversation: { ...conv, active: false } });
    for (const a of o.participants) {
      release(a);
      if (getAgent(a.id) && a.status === o.status) setState(a, { status: 'idle', taskLabel: '', progress: 0, location: { kind: 'desk' } });
      touch(a, true);
    }
  }
}

/** Reunião convocada pelo usuário. Retorna assim que começa; as falas chegam por WebSocket. */
export function startMeeting(officeId: string, topicRaw: unknown, agentIds: unknown): Conversation {
  const office = mustGetOffice(officeId);
  const topic = String(topicRaw ?? '').trim().slice(0, 200);
  if (!topic) throw new HttpError(400, 'Informe a pauta da reunião.');
  if (!Array.isArray(agentIds) || agentIds.length < 2) throw new HttpError(400, 'Escolha pelo menos dois agentes para a reunião.');
  const picked: Agent[] = [];
  for (const id of [...new Set(agentIds.map(String))]) {
    const a = getAgent(id);
    if (!a || a.officeId !== officeId) throw new HttpError(400, 'Agente da reunião não encontrado neste escritório.');
    if (a.connection.provider === 'external') throw new HttpError(409, `${a.name} trabalha em outro sistema e só reporta atividade; não pode ser convocado para reuniões por aqui.`);
    if (!a.health.ok) throw new HttpError(409, `${a.name} não está conectado: ${a.health.detail}`);
    if (!isFree(a)) throw new HttpError(409, `${a.name} está ocupado agora (${a.taskLabel || a.status}). Tente quando terminar.`);
    picked.push(a);
  }
  for (const a of picked) claim(a);
  const conv = conversationsRepo.create(officeId, 'meeting', `Reunião: ${topic}`, picked.map((a) => a.id));
  broadcast(officeId, { type: 'conversation.update', conversation: conv });
  runDialogue({
    officeId, kind: 'meeting', title: conv.title, topic, participants: picked, rounds: 2,
    status: 'meeting', roomId: roomOfType(office, ['meeting']), conversation: conv,
  }).catch((e) => console.error('[erro] reunião:', errText(e)));
  return conv;
}

const SOCIAL_TOPICS = [
  'como está o trabalho de hoje', 'as pautas mais interessantes do dia',
  'ideias para melhorar a redação', 'o que cada um está achando do ritmo da equipe',
];

/** Bate-papo curto entre dois agentes ociosos (somente se settings.socialChat). */
export function startSocialChat(office: Office, a: Agent, b: Agent): void {
  if (!claim(a)) return;
  if (!claim(b)) { release(a); return; }
  const topic = SOCIAL_TOPICS[Math.floor(Math.random() * SOCIAL_TOPICS.length)];
  const conv = conversationsRepo.create(office.id, 'agents', `${a.name} e ${b.name}`, [a.id, b.id]);
  broadcast(office.id, { type: 'conversation.update', conversation: conv });
  runDialogue({
    officeId: office.id, kind: 'agents', title: conv.title, topic, participants: [a, b],
    rounds: 1 + Math.floor(Math.random() * 2), status: 'talking',
    roomId: roomOfType(office, ['cafeteria', 'lounge']), conversation: conv,
  }).catch((e) => console.error('[erro] conversa:', errText(e)));
}
