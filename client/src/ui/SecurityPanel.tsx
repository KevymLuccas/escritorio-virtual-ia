import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SecurityEvent, SecurityReport } from '../../../shared/types.ts';
import { api } from '../game/api.ts';
import { useGame } from '../game/store.ts';
import { Panel, Tabs, fmtTime } from './common.tsx';
import { Icon, type IconName } from './icons.tsx';

type Tab = 'status' | 'agents' | 'events';
type Level = 'ok' | 'warn' | 'bad';
const LEVEL_ICON: Record<Level, IconName> = { ok: 'checkCircle', warn: 'alert', bad: 'xCircle' };

const EVENT: Record<SecurityEvent['kind'], { icon: IconName; level: Level }> = {
  login_ok: { icon: 'unlock', level: 'ok' },
  login_failed: { icon: 'lock', level: 'warn' },
  login_blocked: { icon: 'ban', level: 'bad' },
  ingest_denied: { icon: 'ban', level: 'warn' },
  ingest_rate_limited: { icon: 'gauge', level: 'warn' },
  viewers_revoked: { icon: 'logout', level: 'ok' },
  admins_revoked: { icon: 'logout', level: 'ok' },
  ingest_rotated: { icon: 'refresh', level: 'ok' },
};

const PROVIDER: Record<string, string> = {
  anthropic: 'Anthropic', openai: 'OpenAI-compatível', ollama: 'Ollama', webhook: 'Webhook', external: 'Externo (reporta)', demo: 'Demonstração',
};

function Check({ level, title, children, action }: { level: Level; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`row-item sec-${level}`}>
      <Icon name={LEVEL_ICON[level]} size={16} className="row-ico" />
      <div><b>{title}</b><div className="muted small">{children}</div></div>
      {action}
    </div>
  );
}

/** Segurança: tudo aqui vem do estado real do servidor e dos agentes. */
export function SecurityPanel() {
  const office = useGame((s) => s.office)!;
  const agentsMap = useGame((s) => s.agents);
  const notify = useGame((s) => s.notify);
  const setPanel = useGame((s) => s.setPanel);
  const [tab, setTab] = useState<Tab>('status');
  const [report, setReport] = useState<SecurityReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const agents = useMemo(() => Object.values(agentsMap).sort((a, b) => a.createdAt - b.createdAt), [agentsMap]);

  const load = useCallback(() => {
    api<SecurityReport>('GET', `/offices/${office.id}/security`).then((r) => { setReport(r); setError(''); }, (e) => setError(e.message));
  }, [office.id]);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  const act = async (question: string, run: () => Promise<string>) => {
    if (!confirm(question)) return;
    setBusy(true);
    try { notify('success', await run()); load(); } catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };
  const revokeViewers = () => act(
    'Revogar todos os links de visitante deste escritório? Quem estiver assistindo por um link perde o acesso na hora; será preciso gerar e enviar um link novo.',
    async () => { const r = await api<{ revoked: number }>('DELETE', `/offices/${office.id}/share`); return `${r.revoked} link(s) de visitante revogado(s).`; });
  const rotateIngest = () => act(
    'Gerar um novo token de integração? O token atual para de funcionar e os agentes externos precisarão do novo (Ajustes → Integração).',
    async () => { await api('POST', `/offices/${office.id}/ingest-token`); return 'Novo token de integração gerado. Copie-o em Ajustes → Integração.'; });
  const revokeAdmins = () => act(
    'Encerrar todas as sessões de administrador, inclusive esta? Todos precisarão entrar de novo com a senha.',
    async () => { await api('DELETE', '/auth/sessions'); setTimeout(() => location.reload(), 800); return 'Sessões encerradas. Recarregando…'; });

  const https = location.protocol === 'https:';
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const unhealthy = agents.filter((a) => !a.health.ok || a.status === 'problem');
  const denied = report?.events.filter((e) => EVENT[e.kind].level !== 'ok').length ?? 0;

  return (
    <Panel title="Segurança" icon="shield" wide onClose={() => setPanel(null)}>
      <Tabs value={tab} onChange={setTab} items={[['status', 'Proteção'], ['agents', `Agentes${unhealthy.length ? ` (${unhealthy.length})` : ''}`], ['events', `Registro${denied ? ` (${denied})` : ''}`]]} />
      {error && <p className="bad">Não foi possível ler o estado de segurança: {error}</p>}
      {!report && !error && <p className="muted">Carregando…</p>}

      {report && tab === 'status' && (
        <div className="stack">
          <Check level={report.authRequired ? 'ok' : 'bad'} title="Senha de administrador">
            {report.authRequired
              ? `Ativa. ${report.adminSessions} sessão(ões) de administrador aberta(s).`
              : 'Não configurada: qualquer pessoa que alcance este endereço é administradora. Defina ADMIN_PASSWORD no arquivo server/.env e reinicie o servidor antes de expor na internet.'}
          </Check>
          <Check level={https ? 'ok' : local ? 'warn' : 'bad'} title="Conexão cifrada (HTTPS)">
            {https ? 'Esta página está sendo servida com HTTPS.'
              : local ? 'Acesso local sem HTTPS. Tudo bem nesta máquina; ao publicar, coloque atrás de um proxy com HTTPS.'
                : 'Esta página está sem HTTPS: senha e tokens trafegam em texto puro. Coloque o servidor atrás de um proxy com HTTPS.'}
          </Check>
          <Check level="ok" title="Credenciais dos agentes">
            Chaves de API ficam cifradas no banco (AES-256-GCM) e nunca são enviadas ao navegador. Chave de cifragem: {report.secretKeySource === 'env'
              ? 'variável de ambiente SECRET_KEY.'
              : 'arquivo secret.key na pasta de dados do servidor (inclua no backup; sem ele as credenciais salvas não abrem).'}
          </Check>
          <Check level={report.viewerLinks.length ? 'warn' : 'ok'} title="Links de visitante"
            action={report.viewerLinks.length > 0 && <button className="btn sm danger" disabled={busy} onClick={revokeViewers}>Revogar todos</button>}>
            {report.viewerLinks.length
              ? `${report.viewerLinks.length} link(s) somente-leitura ativo(s); o mais antigo é de ${fmtTime(report.viewerLinks[report.viewerLinks.length - 1].createdAt)}. Quem tem o link vê o escritório, mas não altera nada.`
              : 'Nenhum link de visitante ativo.'}
          </Check>
          <Check level="ok" title="Token de integração dos agentes"
            action={<button className="btn sm" disabled={busy} onClick={rotateIngest}>Gerar novo</button>}>
            {report.ingestTokenCreatedAt ? `Criado em ${fmtTime(report.ingestTokenCreatedAt)}.` : 'Ainda não foi gerado (é criado ao abrir Ajustes → Integração).'} Troque se suspeitar que vazou.
          </Check>
          {report.authRequired && (
            <Check level="ok" title="Sessões de administrador"
              action={<button className="btn sm danger" disabled={busy} onClick={revokeAdmins}>Encerrar todas</button>}>
              Use se alguém que não deveria mais ter acesso ficou conectado. Senha errada 10 vezes em 10 minutos bloqueia novas tentativas da mesma origem.
            </Check>
          )}
        </div>
      )}

      {report && tab === 'agents' && (
        <div className="stack">
          {agents.length === 0 && <p className="muted">Nenhum agente conectado.</p>}
          {agents.map((a) => {
            const c = a.connection;
            const level: Level = !a.health.ok || a.status === 'problem' ? 'bad' : c.provider === 'demo' ? 'warn' : 'ok';
            const cred = c.provider === 'external' ? 'autentica pelo token de integração'
              : c.provider === 'demo' ? 'sem credencial (respostas simuladas)'
                : c.hasSecret ? 'credencial cifrada no servidor'
                  : c.secretEnv ? `credencial na variável de ambiente ${c.secretEnv}` : 'sem credencial';
            return (
              <button key={a.id} className={`row-item click sec-${level}`} onClick={() => useGame.getState().selectAgent(a.id)}>
                <Icon name={LEVEL_ICON[level]} size={16} className="row-ico" />
                <div>
                  <b>{a.name}</b> <span className="pill">{PROVIDER[c.provider] ?? c.provider}</span>
                  <div className="muted small">{a.health.detail || (a.health.ok ? 'Conexão em ordem.' : 'Sem conexão.')}</div>
                  <div className="muted small">{cred}{a.permissions.canPublish ? ' · pode publicar sem aprovação' : ''}</div>
                </div>
                {a.health.checkedAt > 0 && <time>{fmtTime(a.health.checkedAt)}</time>}
              </button>
            );
          })}
        </div>
      )}

      {report && tab === 'events' && (
        <div className="stack">
          <p className="muted small">Acessos e tentativas negadas desde que o servidor iniciou ({fmtTime(report.startedAt)}). Este registro fica na memória e zera quando o servidor reinicia.</p>
          {report.events.length === 0 && <p className="muted">Nenhum evento de acesso registrado desde o início.</p>}
          {report.events.map((e, i) => (
            <div key={`${e.ts}-${i}`} className={`row-item sec-${EVENT[e.kind].level}`}>
              <Icon name={EVENT[e.kind].icon} size={16} className="row-ico" />
              <div>{e.detail}</div>
              <time>{fmtTime(e.ts)}</time>
            </div>
          ))}
          {report.errors.length > 0 && <h3>Erros recentes do escritório</h3>}
          {report.errors.map((e) => (
            <div key={e.id} className="row-item sec-bad">
              <Icon name="alertCircle" size={16} className="row-ico" />
              <div><b>{e.scope}</b><div className="muted small">{e.message}</div></div>
              <time>{fmtTime(e.ts)}</time>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
