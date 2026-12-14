import { useEffect, useState } from 'react';
import type { Platform, PlatformStatus, Report, Story, StoryStage } from '../../../shared/types.ts';
import { STAGE_LABEL, STATUS_LABEL } from '../../../shared/types.ts';
import { api } from '../game/api.ts';
import { useGame } from '../game/store.ts';
import { Meter, Panel, Tabs, fmtTime } from './common.tsx';
import { Icon } from './icons.tsx';

type Tab = 'queue' | 'approval' | 'calendar' | 'platforms' | 'report';
const PLATFORM_LABEL: Record<Platform, string> = { internal: 'Arquivo interno', site: 'Site próprio', facebook: 'Facebook', instagram: 'Instagram' };
const FLOW: StoryStage[] = ['research', 'verify', 'write', 'edit', 'media', 'prepare', 'approval'];
const IN_PROGRESS = new Set<StoryStage>(['research', 'verify', 'write', 'edit', 'media', 'prepare']);

function StoryCard({ s, onOpen }: { s: Story; onOpen: () => void }) {
  const idx = FLOW.indexOf(s.stage);
  return (
    <button className="story" onClick={onOpen}>
      <div className="story-top">
        <b>{s.title || s.topic || 'Pauta em definição'}</b>
        <span className={`pill st-${s.stage}`}>{STAGE_LABEL[s.stage]}</span>
      </div>
      {idx >= 0 && <div className="flow">{FLOW.map((st, i) => <i key={st} className={i < idx ? 'done' : i === idx ? 'cur' : ''} title={STAGE_LABEL[st]} />)}</div>}
      {s.waitingFor && <div className="bad small inline-ico"><Icon name="pause" size={13} />{s.waitingFor}</div>}
      <div className="muted small">{s.sourceName || 'sem fonte'} · {fmtTime(s.updatedAt)}{s.simulated ? ' · contém etapas simuladas' : ''}</div>
    </button>
  );
}

function StoryDetail({ s, platforms, onBack }: { s: Story; platforms: PlatformStatus[]; onBack: () => void }) {
  const admin = useGame((x) => x.session?.role === 'admin');
  const notify = useGame((x) => x.notify);
  const [title, setTitle] = useState(s.title);
  const [body, setBody] = useState(s.body);
  const [caption, setCaption] = useState(s.caption);
  const [targets, setTargets] = useState<Platform[]>(['internal']);
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setTitle(s.title); setBody(s.body); setCaption(s.caption); }, [s.id, s.updatedAt]);
  const canDecide = admin && (s.stage === 'approval' || s.stage === 'error' || s.stage === 'scheduled');
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); notify('success', ok); } catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };
  const save = () => api('PATCH', `/stories/${s.id}`, { title, body, caption });
  return (
    <div className="stack">
      <button className="btn sm self-start" onClick={onBack}><Icon name="back" size={14} />Voltar</button>
      {s.simulated && <div className="warn">Esta matéria contém etapas feitas por agentes em <b>modo demonstração</b>. O texto não foi produzido por IA real.</div>}
      {s.waitingFor && <div className="warn inline-ico"><Icon name="pause" size={14} />{s.waitingFor}</div>}
      {s.imageUrl && <img className="story-img" src={s.imageUrl} alt="" />}
      <label className="field"><span className="field-label">Título</span><input value={title} onChange={(e) => setTitle(e.target.value)} disabled={!canDecide} /></label>
      <label className="field"><span className="field-label">Matéria</span><textarea rows={9} value={body} onChange={(e) => setBody(e.target.value)} disabled={!canDecide} /></label>
      <label className="field"><span className="field-label">Legenda para redes</span><textarea rows={3} value={caption} onChange={(e) => setCaption(e.target.value)} disabled={!canDecide} /></label>
      {s.sourceUrl && <a href={s.sourceUrl} target="_blank" rel="noreferrer noopener">Fonte: {s.sourceName || s.sourceUrl}</a>}

      {canDecide && (
        <div className="approve">
          <span className="k">Publicar em</span>
          <div className="pills">
            {platforms.map((p) => (
              <button key={p.platform} className={`pill toggle ${targets.includes(p.platform) ? 'on' : ''}`} disabled={!p.configured}
                title={p.configured ? '' : `Falta configurar: ${p.missing.join(', ')}`}
                onClick={() => setTargets((t) => (t.includes(p.platform) ? t.filter((x) => x !== p.platform) : [...t, p.platform]))}>
                {!p.configured && <Icon name="lock" size={12} />}{PLATFORM_LABEL[p.platform]}
              </button>
            ))}
          </div>
          <label className="field"><span className="field-label">Agendar (opcional)</span>
            <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
          <div className="row">
            <button className="btn" disabled={busy} onClick={() => run(save, 'Texto salvo.')}>Salvar edição</button>
            <button className="btn danger" disabled={busy} onClick={() => run(() => api('POST', `/stories/${s.id}/reject`), 'Matéria rejeitada.')}>Rejeitar</button>
            <button className="btn primary" disabled={busy || targets.length === 0}
              onClick={() => run(async () => { await save(); await api('POST', `/stories/${s.id}/approve`, { platforms: targets, scheduledAt: when ? new Date(when).getTime() : undefined }); }, when ? 'Publicação agendada.' : 'Aprovada. Publicando…')}>
              {when ? 'Aprovar e agendar' : 'Aprovar e publicar'}
            </button>
          </div>
        </div>
      )}

      {s.results.length > 0 && (
        <div><span className="k">Resultado da publicação</span>
          {s.results.map((r, i) => <div key={i} className={`inline-ico ${r.ok ? 'ok' : 'bad'}`}><Icon name={r.ok ? 'check' : 'x'} size={14} />{PLATFORM_LABEL[r.platform]} — {r.detail} <span className="muted small">{fmtTime(r.ts)}</span></div>)}
        </div>
      )}
      <div><span className="k">Linha de produção</span>
        {s.steps.map((st, i) => (
          <details key={i} className="step">
            <summary><b>{STAGE_LABEL[st.stage]}</b> · {st.agentName}{st.simulated && <span className="muted"> · roteirizada</span>}<time>{fmtTime(st.ts)}</time></summary>
            <pre>{st.output}</pre>
          </details>
        ))}
        {s.steps.length === 0 && <p className="muted">Nenhuma etapa concluída ainda.</p>}
      </div>
    </div>
  );
}

export function NewsPanel() {
  const office = useGame((s) => s.office)!;
  const stories = useGame((s) => s.stories);
  const admin = useGame((s) => s.session?.role === 'admin');
  const notify = useGame((s) => s.notify);
  const setPanel = useGame((s) => s.setPanel);
  const [tab, setTab] = useState<Tab>('queue');
  const [open, setOpen] = useState<string | null>(null);
  const [topic, setTopic] = useState('');
  const [platforms, setPlatforms] = useState<PlatformStatus[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api<PlatformStatus[]>('GET', `/offices/${office.id}/platforms`).then(setPlatforms).catch((e) => notify('error', e.message)); }, [office.id]);
  useEffect(() => { if (tab === 'report') api<Report>('GET', `/offices/${office.id}/report`).then(setReport).catch((e) => notify('error', e.message)); }, [tab, stories.length]);

  const start = async () => {
    setBusy(true);
    try { await api<Story>('POST', `/offices/${office.id}/stories`, { topic: topic.trim() || undefined }); setTopic(''); notify('info', 'Pauta iniciada. Acompanhe os agentes trabalhando.'); }
    catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };

  const current = open ? stories.find((s) => s.id === open) : null;
  const approval = stories.filter((s) => s.stage === 'approval' || s.stage === 'error');
  const calendar = stories.filter((s) => s.stage === 'scheduled' || s.stage === 'published')
    .sort((a, b) => (b.scheduledAt ?? b.updatedAt) - (a.scheduledAt ?? a.updatedAt));
  const days = new Map<string, Story[]>();
  calendar.forEach((s) => {
    const k = new Date(s.scheduledAt ?? s.updatedAt).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    days.set(k, [...(days.get(k) ?? []), s]);
  });

  return (
    <Panel title="Redação" icon="newspaper" wide onClose={() => setPanel(null)}>
      {current ? <StoryDetail s={current} platforms={platforms} onBack={() => setOpen(null)} /> : (
        <>
          <Tabs value={tab} onChange={setTab} items={[['queue', 'Fila'], ['approval', `Aprovação${approval.length ? ` (${approval.length})` : ''}`], ['calendar', 'Calendário'], ['platforms', 'Plataformas'], ['report', 'Relatórios']]} />
          {tab === 'queue' && (
            <div className="stack">
              {admin && (
                <form className="row" onSubmit={(e) => { e.preventDefault(); start(); }}>
                  <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Tema da pauta (vazio = pesquisador escolhe nos feeds)" />
                  <button className="btn primary" disabled={busy}>Nova pauta</button>
                </form>
              )}
              {stories.filter((s) => IN_PROGRESS.has(s.stage)).map((s) => <StoryCard key={s.id} s={s} onOpen={() => setOpen(s.id)} />)}
              {stories.filter((s) => IN_PROGRESS.has(s.stage)).length === 0 && <p className="muted">Nenhuma pauta em produção.</p>}
              {stories.some((s) => s.stage === 'rejected') && <span className="k">Rejeitadas</span>}
              {stories.filter((s) => s.stage === 'rejected').map((s) => <StoryCard key={s.id} s={s} onOpen={() => setOpen(s.id)} />)}
            </div>
          )}
          {tab === 'approval' && (
            <div className="stack">
              {approval.length === 0 && <p className="muted">Nada aguardando aprovação.</p>}
              {approval.map((s) => <StoryCard key={s.id} s={s} onOpen={() => setOpen(s.id)} />)}
            </div>
          )}
          {tab === 'calendar' && (
            <div className="stack">
              {days.size === 0 && <p className="muted">Nenhuma matéria agendada ou publicada.</p>}
              {[...days.entries()].map(([day, list]) => (
                <div key={day}><span className="k">{day}</span>{list.map((s) => <StoryCard key={s.id} s={s} onOpen={() => setOpen(s.id)} />)}</div>
              ))}
            </div>
          )}
          {tab === 'platforms' && (
            <div className="stack">
              {platforms.map((p) => (
                <div key={p.platform} className="row-item">
                  <Icon name={p.configured ? 'checkCircle' : 'lock'} size={16} className={`row-ico ${p.configured ? 'ok' : ''}`} />
                  <div><b>{PLATFORM_LABEL[p.platform]}</b>
                    {p.configured ? <div className="ok">Configurada</div> : <div className="bad">Falta definir no <code>server/.env</code>: {p.missing.map((m) => <code key={m}>{m}</code>)}</div>}
                  </div>
                </div>
              ))}
              <p className="muted small">As credenciais das plataformas ficam somente no servidor. Depois de editar o <code>.env</code>, reinicie o backend.</p>
            </div>
          )}
          {tab === 'report' && (
            <div className="stack">
              {!report ? <p className="muted">Carregando…</p> : (
                <>
                  <div className="grid2">
                    <div className="stat"><b>{report.publishedTotal}</b><span>publicadas</span></div>
                    {Object.entries(report.storiesByStage).map(([k, v]) => <div key={k} className="stat"><b>{v}</b><span>{STAGE_LABEL[k as StoryStage] ?? k}</span></div>)}
                  </div>
                  <span className="k">Agentes</span>
                  {report.agents.map((a) => (
                    <div key={a.id} className="rel"><span>{a.name} · {STATUS_LABEL[a.status]} · {a.tasksDone} tarefas</span><Meter value={a.productivity} /></div>
                  ))}
                  {report.agents.length === 0 && <p className="muted">Nenhum agente.</p>}
                  <span className="k">Erros recentes</span>
                  {report.errors.length === 0 && <p className="muted">Nenhum erro registrado.</p>}
                  {report.errors.map((e) => <div key={e.id} className="row-item"><Icon name="alert" size={16} className="row-ico" /><div><b>{e.scope}</b> {e.message}<time>{fmtTime(e.ts)}</time></div></div>)}
                </>
              )}
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
