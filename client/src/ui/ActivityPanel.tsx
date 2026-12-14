import { useMemo, useState } from 'react';
import { activityLabel } from '../../../shared/types.ts';
import { useGame, type FeedItem } from '../game/store.ts';
import { Icon, STATUS_ICON, statusTone, type IconName } from './icons.tsx';

type Filter = 'all' | 'speech' | 'status' | 'story';
const FILTERS: [Filter, string][] = [['all', 'Tudo'], ['speech', 'Falas'], ['status', 'Tarefas'], ['story', 'Matérias']];
const KIND_ICON: Record<FeedItem['kind'], IconName> = { status: 'terminal', speech: 'message', story: 'newspaper', note: 'info' };

const clock = (ts: number) => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const day = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

/** Painel lateral: quem está fazendo o quê agora + log ao vivo de falas, tarefas e horários. */
export function ActivityPanel() {
  const open = useGame((s) => s.activityOpen);
  const building = useGame((s) => s.panel === 'build');
  const agentsMap = useGame((s) => s.agents);
  const feed = useGame((s) => s.feed);
  const rooms = useGame((s) => s.office?.layout.rooms) ?? [];
  const selected = useGame((s) => s.selectedAgent);
  const [filter, setFilter] = useState<Filter>('all');
  const [only, setOnly] = useState<string | null>(null);
  const agents = useMemo(() => Object.values(agentsMap).sort((a, b) => a.createdAt - b.createdAt), [agentsMap]);
  const rows = useMemo(
    () => feed.filter((f) => (filter === 'all' || f.kind === filter) && (!only || f.agentId === only)).slice(0, 150),
    [feed, filter, only],
  );
  if (!open || building) return null;
  const today = day(Date.now());

  return (
    <aside className="activity" aria-label="Atividade dos agentes">
      <header>
        <h2>Atividade</h2>
        <span className="muted small">{agents.length} {agents.length === 1 ? 'agente' : 'agentes'}</span>
        <button className="x" onClick={() => useGame.setState({ activityOpen: false })} aria-label="Recolher painel"><Icon name="x" size={14} /></button>
      </header>

      <div className="act-agents">
        {agents.length === 0 && <p className="muted small">Nenhum agente conectado.</p>}
        {agents.map((a) => (
          <button key={a.id} className={`act-agent ${selected === a.id ? 'on' : ''}`}
            onClick={() => { useGame.getState().selectAgent(a.id); setOnly(only === a.id ? null : a.id); }}>
            <span className="act-ava">
              {a.photo ? <img src={a.photo} alt="" /> : a.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="act-info">
              <b>{a.name}<small>{a.role}</small></b>
              <span className={`act-status tone-${statusTone(a.status)}`}>
                <Icon name={STATUS_ICON[a.status]} size={12} />
                <span>{activityLabel(a, rooms)}</span>
              </span>
            </span>
            {a.progress > 0 && a.progress < 1 && <span className="act-pct">{Math.round(a.progress * 100)}%</span>}
          </button>
        ))}
      </div>

      <div className="act-filters" role="tablist">
        {FILTERS.map(([k, label]) => <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{label}</button>)}
        {only && <button className="act-only" onClick={() => setOnly(null)} title="Mostrar todos">{agentsMap[only]?.name ?? 'Agente'}<Icon name="x" size={11} /></button>}
      </div>

      <div className="act-feed">
        {rows.length === 0 && <p className="muted small">Nada registrado ainda. As falas, tarefas e mudanças de estado aparecem aqui em tempo real.</p>}
        {rows.map((f) => (
          <div key={f.id} className={`act-row k-${f.kind}`}>
            <time>{day(f.ts) !== today && `${day(f.ts)} `}{clock(f.ts)}</time>
            <Icon name={f.kind === 'status' && f.status ? STATUS_ICON[f.status] : KIND_ICON[f.kind]} size={13} className="act-ico" />
            <p>{f.agentName && <b>{f.agentName} </b>}{f.kind === 'speech' ? `“${f.text}”` : f.text}</p>
          </div>
        ))}
      </div>
    </aside>
  );
}
