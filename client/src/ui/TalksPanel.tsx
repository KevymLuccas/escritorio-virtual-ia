import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatMessage, Conversation } from '../../../shared/types.ts';
import { api } from '../game/api.ts';
import { useGame } from '../game/store.ts';
import { Panel, fmtTime } from './common.tsx';
import { Icon, type IconName } from './icons.tsx';

const KIND = { user: 'Com você', agents: 'Entre agentes', meeting: 'Reunião' };
const KIND_ICON: Record<Conversation['kind'], IconName> = { user: 'user', agents: 'message', meeting: 'users' };

export function TalksPanel() {
  const office = useGame((s) => s.office)!;
  const conversations = useGame((s) => s.conversations);
  const live = useGame((s) => s.liveMessages);
  const agentsMap = useGame((s) => s.agents);
  const admin = useGame((s) => s.session?.role === 'admin');
  const notify = useGame((s) => s.notify);
  const setPanel = useGame((s) => s.setPanel);
  const [openId, setOpenId] = useState<string | null>(() => {
    const v = sessionStorage.getItem('vao_conv');
    sessionStorage.removeItem('vao_conv');
    return v;
  });
  const [loaded, setLoaded] = useState<ChatMessage[]>([]);
  const [topic, setTopic] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const agents = useMemo(() => Object.values(agentsMap), [agentsMap]);
  const available = agents.filter((a) => a.status !== 'offline');

  useEffect(() => {
    setLoaded([]);
    if (openId) api<Conversation>('GET', `/conversations/${openId}`).then((c) => setLoaded(c.messages ?? [])).catch((e) => notify('error', e.message));
  }, [openId]);

  const messages = useMemo(() => {
    if (!openId) return [];
    const seen = new Set(loaded.map((m) => m.id));
    return [...loaded, ...(live[openId] ?? []).filter((m) => !seen.has(m.id))];
  }, [loaded, live, openId]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages.length]);

  const meet = async () => {
    if (picked.length < 2) return notify('warning', 'Escolha pelo menos 2 agentes para a reunião.');
    if (!topic.trim()) return notify('warning', 'Informe o assunto da reunião.');
    setBusy(true);
    try {
      const c = await api<Conversation>('POST', `/offices/${office.id}/meetings`, { topic: topic.trim(), agentIds: picked });
      setTopic(''); setPicked([]); setOpenId(c.id);
    } catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };

  const conv = conversations.find((c) => c.id === openId);
  return (
    <Panel title="Conversas e reuniões" icon="message" wide onClose={() => setPanel(null)}>
      {openId ? (
        <div className="chat tall">
          <div className="row"><button className="btn sm" onClick={() => setOpenId(null)}><Icon name="back" size={14} />Voltar</button><b>{conv?.title ?? 'Conversa'}</b>{conv?.active && <span className="live">ao vivo</span>}</div>
          {messages.some((m) => m.simulated) && <p className="muted small">Falas roteirizadas do modo demonstração.</p>}
          <div className="chat-log">
            {messages.length === 0 && <p className="muted">{conv?.active ? 'Aguardando as primeiras falas…' : 'Sem mensagens.'}</p>}
            {messages.map((m) => (
              <div key={m.id} className={`msg ${m.from === 'user' ? 'me' : ''}`}>
                <div className="msg-from">{m.fromName}<time>{new Date(m.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></div>
                <div className="msg-body">{m.text}</div>
              </div>
            ))}
            <div ref={end} />
          </div>
        </div>
      ) : (
        <div className="stack">
          {admin && (
            <div className="meet">
              <span className="k">Convocar reunião na sala de reuniões</span>
              <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Assunto (ex.: pautas da semana)" />
              <div className="pills">
                {available.map((a) => (
                  <button key={a.id} className={`pill toggle ${picked.includes(a.id) ? 'on' : ''}`}
                    onClick={() => setPicked((p) => (p.includes(a.id) ? p.filter((x) => x !== a.id) : [...p, a.id]))}>{a.name}</button>
                ))}
                {available.length < 2 && <span className="muted small">São necessários pelo menos 2 agentes conectados.</span>}
              </div>
              <button className="btn primary" disabled={busy || available.length < 2} onClick={meet}>{busy ? 'Convocando…' : 'Iniciar reunião'}</button>
            </div>
          )}
          <span className="k">Histórico</span>
          {conversations.length === 0 && <p className="muted">Nenhuma conversa registrada ainda.</p>}
          {conversations.map((c) => (
            <button key={c.id} className="row-item click" onClick={() => setOpenId(c.id)}>
              <Icon name={KIND_ICON[c.kind]} size={16} className="row-ico" />
              <div><b>{c.title}</b><div className="muted small">{KIND[c.kind]} · {c.participants.map((p) => agentsMap[p]?.name).filter(Boolean).join(', ')}</div></div>
              <span className="row-meta">{c.active ? <span className="live">ao vivo</span> : <time>{fmtTime(c.startedAt)}</time>}</span>
            </button>
          ))}
        </div>
      )}
    </Panel>
  );
}
