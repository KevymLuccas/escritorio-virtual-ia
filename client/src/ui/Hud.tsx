import { useEffect, useMemo, useState } from 'react';
import { useGame, type Panel } from '../game/store.ts';
import { Icon } from './icons.tsx';

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  return <span>{now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>;
}

function Toasts() {
  const notifications = useGame((s) => s.notifications);
  const dismiss = useGame((s) => s.dismiss);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const fresh = notifications.filter((n) => now - n.ts < 7000).slice(0, 3);
  return (
    <div className="toasts">
      {fresh.map((n) => (
        <button key={n.id} className={`toast ${n.kind}`} onClick={() => dismiss(n.id)}>{n.text}</button>
      ))}
    </div>
  );
}

export function Hud() {
  const office = useGame((s) => s.office)!;
  const agentsMap = useGame((s) => s.agents);
  const session = useGame((s) => s.session);
  const online = useGame((s) => s.online);
  const panel = useGame((s) => s.panel);
  const setPanel = useGame((s) => s.setPanel);
  const notifications = useGame((s) => s.notifications);
  const [bell, setBell] = useState(false);
  const activityOpen = useGame((s) => s.activityOpen);
  const agents = useMemo(() => Object.values(agentsMap), [agentsMap]);
  const admin = session?.role === 'admin';
  const active = agents.filter((a) => a.status !== 'offline');
  const productivity = active.length ? Math.round(active.reduce((s, a) => s + a.productivity, 0) / active.length) : 0;
  // alertas reais: servidor sem senha + agentes com falha de conexão
  const alerts = (session && !session.authRequired ? 1 : 0) + agents.filter((a) => !a.health.ok || a.status === 'problem').length;
  const toggle = (p: Panel) => setPanel(panel === p ? null : p);
  const demo = agents.some((a) => a.connection.provider === 'demo');

  return (
    <>
      <div className="hud-top">
        <span />
        <div className="hud-stats">
          {demo && (
            <span className="demo-badge" title="Equipe fictícia com tarefas e respostas roteirizadas. Nenhuma IA real está conectada.">Modo demonstração</span>
          )}
          <div className="hud-item" title="Agentes conectados"><Icon name="users" size={15} /><b>{agents.length}</b></div>
          <div className="hud-item hide-sm" title="Produtividade média dos agentes ativos"><Icon name="gauge" size={15} /><b>{productivity}%</b></div>
          <div className="hud-item hide-sm" title="Relógio"><Icon name="clock" size={15} /><b><Clock /></b></div>
          <button className={`hud-item btn-bell ${bell ? 'on' : ''}`} onClick={() => setBell(!bell)} title="Notificações" aria-label="Notificações">
            <Icon name="bell" size={15} />{notifications.length > 0 && <small>{notifications.length}</small>}
          </button>
          <span className="hud-item" title={online ? 'Tempo real conectado' : 'Reconectando…'}><span className={`dot ${online ? 'on' : 'off'}`} /></span>
        </div>
      </div>

      {bell && (
        <div className="bell-list">
          {notifications.length === 0 && <p className="muted">Sem notificações.</p>}
          {notifications.map((n) => (
            <div key={n.id} className={`bell-item ${n.kind}`}>
              <span>{n.text}</span>
              <time>{new Date(n.ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>
            </div>
          ))}
        </div>
      )}

      {!admin && <div className="viewer-badge"><Icon name="eye" size={14} />Modo visitante · somente visualização</div>}

      <nav className="dock">
        <button className={activityOpen ? 'on' : ''} onClick={() => useGame.setState({ activityOpen: !activityOpen })}><Icon name="activity" size={18} />Atividade</button>
        {admin && (
          <button className={panel === 'security' ? 'on' : ''} onClick={() => toggle('security')}>
            <Icon name="shield" size={18} />Segurança{alerts > 0 && <em>{alerts}</em>}
          </button>
        )}
        <button className={panel === 'talks' ? 'on' : ''} onClick={() => toggle('talks')}><Icon name="message" size={18} />Conversas</button>
        <button className={panel === 'settings' ? 'on' : ''} onClick={() => toggle('settings')}><Icon name="sliders" size={18} />Ajustes</button>
      </nav>

      {agents.length === 0 && !panel && (
        <div className="empty-hint">
          <h3>O escritório está vazio</h3>
          <p>Nenhum agente conectado ainda. {admin ? 'Abra Ajustes → Escritório para conectar um agente de IA real.' : 'Aguarde o administrador conectar os agentes.'}</p>
        </div>
      )}
      <Toasts />
    </>
  );
}
