import { useEffect, useRef, useState } from 'react';
import type { Activity, ChatMessage, Conversation, ConnectionHealth, Memory } from '../../../shared/types.ts';
import { BOND_LABEL, DUTY_LABEL, STATUS_LABEL, bondLevel } from '../../../shared/types.ts';
import { api } from '../game/api.ts';
import { useGame } from '../game/store.ts';
import { Icon, STATUS_ICON, statusTone, type IconName } from './icons.tsx';
import { Meter, Panel, Tabs, fmtTime } from './common.tsx';

type Tab = 'info' | 'chat' | 'memory' | 'history' | 'talks' | 'config';
interface Detail { memories: Memory[]; activities: Activity[]; conversations: Conversation[] }

const MOOD = { happy: 'Feliz', focused: 'Focado', neutral: 'Neutro', tired: 'Cansado', stressed: 'Estressado' };
const CONV_ICON: Record<Conversation['kind'], IconName> = { user: 'user', agents: 'message', meeting: 'users' };
const PROVIDER = { anthropic: 'Anthropic (Claude)', openai: 'OpenAI-compatível', ollama: 'Ollama local', webhook: 'Webhook (agente externo)', external: 'Agente externo (reporta atividade)', demo: 'Demonstração' };

export function AgentPanel() {
  const id = useGame((s) => s.selectedAgent)!;
  const agent = useGame((s) => s.agents[id]);
  const office = useGame((s) => s.office)!;
  const admin = useGame((s) => s.session?.role === 'admin');
  const notify = useGame((s) => s.notify);
  const live = useGame((s) => s.liveMessages);
  const [tab, setTab] = useState<Tab>('info');
  const [detail, setDetail] = useState<Detail | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const load = () => api<Detail>('GET', `/agents/${id}/detail`).then(setDetail).catch((e) => notify('error', e.message));
  useEffect(() => { setDetail(null); setChat([]); setTab('info'); load(); }, [id]);
  useEffect(() => { if (tab !== 'info' && tab !== 'chat') load(); }, [tab, agent?.tasksDone, agent?.status]);

  // carrega a conversa direta existente com o usuário
  useEffect(() => {
    const conv = detail?.conversations.find((c) => c.kind === 'user');
    if (conv && chat.length === 0) api<Conversation>('GET', `/conversations/${conv.id}`).then((c) => setChat(c.messages ?? [])).catch(() => {});
  }, [detail]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [chat, tab]);

  if (!agent) return null;
  const room = office.layout.rooms.find((r) => r.id === agent.department);
  const tone = statusTone(agent.status);

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setText('');
    setChat((c) => [...c, { id: `tmp${Date.now()}`, conversationId: '', from: 'user', fromName: 'Você', text: t, ts: Date.now(), simulated: false }]);
    try {
      const r = await api<{ conversationId: string; reply: ChatMessage }>('POST', `/agents/${id}/chat`, { text: t });
      setChat((c) => [...c, r.reply]);
    } catch (e: any) {
      notify('error', e.message);
      setChat((c) => [...c, { id: `err${Date.now()}`, conversationId: '', from: id, fromName: 'Sistema', text: e.message, ts: Date.now(), simulated: false }]);
    } finally { setBusy(false); }
  };

  const test = async () => {
    setTesting(true);
    try {
      const h = await api<ConnectionHealth>('POST', `/agents/${id}/test`);
      notify(h.ok ? 'success' : 'warning', `${agent.name}: ${h.detail}`);
    } catch (e: any) { notify('error', e.message); } finally { setTesting(false); }
  };

  const remove = async () => {
    if (!confirm(`Remover ${agent.name} do escritório? A memória e o histórico dele serão apagados.`)) return;
    try { await api('DELETE', `/agents/${id}`); useGame.getState().selectAgent(null); } catch (e: any) { notify('error', e.message); }
  };

  const tabs: [Tab, string][] = [['info', 'Perfil'], ['chat', 'Conversar'], ['memory', 'Memória'], ['history', 'Histórico'], ['talks', 'Conversas']];
  if (admin) tabs.push(['config', 'Config']);

  return (
    <Panel title={agent.name} side="right" onClose={() => useGame.getState().selectAgent(null)}>
      <div className="agent-head">
        <div className="avatar">
          {agent.photo ? <img src={agent.photo} alt="" /> : <span>{agent.name.slice(0, 1).toUpperCase()}</span>}
        </div>
        <div>
          <div className="role">{agent.role}{room ? ` · ${room.name}` : ''}</div>
          <div className={`status tone-${tone}`}><Icon name={STATUS_ICON[agent.status]} size={14} />{STATUS_LABEL[agent.status]}</div>
          <div className="muted small">{agent.taskLabel || 'Sem tarefa no momento'}</div>
          {agent.progress > 0 && agent.progress < 1 && <Meter value={agent.progress * 100} />}
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} items={tabs} />

      {tab === 'info' && (
        <div className="stack">
          {agent.connection.provider === 'demo' && (
            <p className="note"><Icon name="info" size={14} />Agente fictício do modo demonstração: respostas roteirizadas, sem IA real.</p>
          )}
          <div className="grid2">
            <div><span className="k">Energia</span><Meter value={agent.energy} /></div>
            <div><span className="k">Produtividade</span><Meter value={agent.productivity} /></div>
            <div><span className="k">Humor</span><b>{MOOD[agent.mood]}</b></div>
            <div><span className="k">Tarefas concluídas</span><b>{agent.tasksDone}</b></div>
          </div>
          {agent.specialty && <p><span className="k">Especialidade</span>{agent.specialty}</p>}
          {agent.personality && <p><span className="k">Personalidade</span>{agent.personality}</p>}
          {agent.backstory && <p><span className="k">História</span>{agent.backstory}</p>}
          {agent.goals && <p><span className="k">Objetivos</span>{agent.goals}</p>}
          <div>
            <span className="k">Responsabilidades e ferramentas</span>
            <div className="pills">
              {agent.duties.map((d) => <span key={d} className="pill">{DUTY_LABEL[d]}</span>)}
              {agent.permissions.canUseWeb && <span className="pill alt"><Icon name="globe" size={12} />Feeds/Web</span>}
              {agent.permissions.canPublish && <span className="pill alt"><Icon name="send" size={12} />Publica sem aprovação</span>}
              {agent.permissions.canChatWithAgents && <span className="pill alt"><Icon name="message" size={12} />Fala com colegas</span>}
              {agent.duties.length === 0 && <span className="muted small">Nenhuma responsabilidade definida</span>}
            </div>
          </div>
          <div className="conn">
            <span className="k">Conexão</span>
            <div><b>{PROVIDER[agent.connection.provider]}</b>{agent.connection.model ? ` · ${agent.connection.model}` : ''}</div>
            <div className={agent.health.ok ? 'ok' : 'bad'}><span className={`dot ${agent.health.ok ? 'on' : 'off'}`} />{agent.health.ok ? 'Conectado' : 'Sem conexão'} · {agent.health.detail || 'ainda não testado'}</div>
            {agent.health.checkedAt > 0 && <div className="muted small">Verificado em {fmtTime(agent.health.checkedAt)}</div>}
            {admin && <button className="btn sm" disabled={testing} onClick={test}>{testing ? 'Testando…' : 'Testar conexão'}</button>}
          </div>
          {Object.keys(agent.relationships).length > 0 && (
            <div>
              <span className="k">Relacionamentos</span>
              {Object.entries(agent.relationships).map(([other, v]) => {
                const o = useGame.getState().agents[other];
                if (!o) return null;
                const bond = bondLevel(agent, o);
                return <div key={other} className="rel"><span>{o.name} <small className="muted">· {BOND_LABEL[bond]}</small></span><Meter value={v} /></div>;
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'chat' && (
        <div className="chat">
          {chat.some((m) => m.simulated) && <p className="muted small">Respostas roteirizadas do modo demonstração.</p>}
          <div className="chat-log">
            {chat.length === 0 && <p className="muted">Envie uma mensagem para conversar diretamente com {agent.name}.</p>}
            {chat.map((m) => (
              <div key={m.id} className={`msg ${m.from === 'user' ? 'me' : ''}`}>
                <div className="msg-body">{m.text}</div>
              </div>
            ))}
            {busy && <div className="msg"><div className="msg-body typing">digitando…</div></div>}
            <div ref={end} />
          </div>
          {admin ? (
            <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Mensagem para ${agent.name}`} disabled={busy || agent.status === 'offline' || agent.connection.provider === 'external'} />
              <button className="btn primary" disabled={busy || !text.trim() || agent.status === 'offline'}>Enviar</button>
            </form>
          ) : <p className="muted small">Visitantes não podem enviar mensagens.</p>}
          {agent.connection.provider === 'external' ? <p className="muted small">Este agente trabalha em outro sistema e só reporta atividade; a conversa com ele acontece por lá.</p>
            : agent.status === 'offline' && <p className="bad small">Agente offline: {agent.health.detail}</p>}
        </div>
      )}

      {tab === 'memory' && (
        <div className="stack">
          {!detail ? <p className="muted">Carregando…</p> : detail.memories.length === 0 ? <p className="muted">Nenhuma memória registrada ainda.</p>
            : detail.memories.map((m) => (
              <div key={m.id} className="row-item"><span className="pill">{m.kind}</span><div>{m.content}<time>{fmtTime(m.ts)}</time></div></div>
            ))}
          {admin && detail && detail.memories.length > 0 && (
            <button className="btn sm danger" onClick={async () => {
              if (!confirm('Apagar toda a memória deste agente?')) return;
              try { await api('DELETE', `/agents/${id}/memories`); load(); } catch (e: any) { notify('error', e.message); }
            }}>Apagar memória</button>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="stack">
          {!detail ? <p className="muted">Carregando…</p> : detail.activities.length === 0 ? <p className="muted">Sem atividades registradas.</p>
            : detail.activities.map((a) => (
              <div key={a.id} className="row-item"><Icon name={STATUS_ICON[a.status]} size={14} className="row-ico" /><div>{a.label || STATUS_LABEL[a.status]}<time>{fmtTime(a.ts)}</time></div></div>
            ))}
        </div>
      )}

      {tab === 'talks' && (
        <div className="stack">
          {!detail ? <p className="muted">Carregando…</p> : detail.conversations.length === 0 ? <p className="muted">Nenhuma conversa ainda.</p>
            : detail.conversations.map((c) => (
              <button key={c.id} className="row-item click" onClick={() => { sessionStorage.setItem('vao_conv', c.id); useGame.setState({ panel: 'talks', selectedAgent: null }); }}>
                <Icon name={CONV_ICON[c.kind]} size={14} className="row-ico" />
                <div>{c.title}<time>{fmtTime(c.startedAt)}{c.active ? ' · ao vivo' : ''}</time></div>
              </button>
            ))}
          <p className="muted small">Mensagens recebidas em tempo real nesta sessão: {Object.values(live).flat().filter((m) => m.from === id).length}</p>
        </div>
      )}

      {tab === 'config' && admin && (
        <div className="stack">
          <button className="btn" onClick={() => useGame.setState({ editingAgent: id, panel: 'hire', selectedAgent: null })}><Icon name="pen" size={14} />Editar agente, aparência e conexão</button>
          <button className="btn danger" onClick={remove}>Remover do escritório</button>
        </div>
      )}
    </Panel>
  );
}
