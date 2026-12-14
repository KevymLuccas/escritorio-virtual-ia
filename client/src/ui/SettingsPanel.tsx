import { useState } from 'react';
import type { Brand, Office, OfficeSettings } from '../../../shared/types.ts';
import { TEMPLATES, type OfficeTemplate } from '../../../shared/defaultLayout.ts';
import { api, setToken } from '../game/api.ts';
import { useGame } from '../game/store.ts';
import { Field, Panel, Tabs, imageToDataUrl } from './common.tsx';
import { Icon } from './icons.tsx';
import { IntegrationTab } from './IntegrationTab.tsx';

type Tab = 'office' | 'integration' | 'brand' | 'ops' | 'offices' | 'share' | 'view';

const THEMES: Record<Brand['theme'], { label: string; primary: string; secondary: string; background: string }> = {
  night: { label: 'Noite urbana', primary: '#f5b942', secondary: '#d7dde6', background: '#07080a' },
  cyberpunk: { label: 'Cyberpunk', primary: '#a855f7', secondary: '#22d3ee', background: '#0b0714' },
  clean: { label: 'Tech clean', primary: '#3b82f6', secondary: '#34d399', background: '#0c1220' },
  warm: { label: 'Editorial quente', primary: '#f59e0b', secondary: '#f43f5e', background: '#150d0a' },
};

export function SettingsPanel() {
  const office = useGame((s) => s.office)!;
  const offices = useGame((s) => s.offices);
  const session = useGame((s) => s.session);
  const quality = useGame((s) => s.quality);
  const walls = useGame((s) => s.walls);
  const city = useGame((s) => s.city);
  const notify = useGame((s) => s.notify);
  const setPanel = useGame((s) => s.setPanel);
  const admin = session?.role === 'admin';
  const [tab, setTab] = useState<Tab>(admin ? 'office' : 'view');
  const [brand, setBrand] = useState<Brand>(office.brand);
  const [settings, setSettings] = useState<OfficeSettings>(office.settings);
  const [feeds, setFeeds] = useState(office.settings.feeds.join('\n'));
  const [newName, setNewName] = useState('');
  const [template, setTemplate] = useState<OfficeTemplate>('tech');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);

  const patch = async (body: { brand?: Brand; settings?: OfficeSettings }, ok: string) => {
    setBusy(true);
    try {
      const o = await api<Office>('PATCH', `/offices/${office.id}`, body);
      useGame.setState((s) => ({ office: o, offices: s.offices.map((x) => (x.id === o.id ? o : x)) }));
      notify('success', ok);
    } catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };

  const createOffice = async () => {
    if (!newName.trim()) return;
    setBusy(true);
    try {
      const o = await api<Office>('POST', '/offices', { companyName: newName.trim(), template });
      useGame.setState((s) => ({ offices: [...s.offices, o] }));
      setNewName('');
      await useGame.getState().openOffice(o.id);
    } catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };

  const applyTemplate = async (t: OfficeTemplate) => {
    if (!confirm(`Trocar o espaço de "${office.brand.companyName}" pelo modelo "${TEMPLATES[t].label}"? As salas e os móveis atuais são substituídos; agentes, conversas e matérias continuam.`)) return;
    setBusy(true);
    try {
      const o = await api<Office>('POST', `/offices/${office.id}/template`, { template: t });
      useGame.setState((s) => ({ office: o, offices: s.offices.map((x) => (x.id === o.id ? o : x)) }));
      notify('success', `Modelo "${TEMPLATES[t].label}" aplicado.`);
    } catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };

  const removeOffice = async (o: Office) => {
    if (!confirm(`Excluir o escritório "${o.brand.companyName}" com todos os agentes, matérias e conversas? Não dá para desfazer.`)) return;
    try {
      await api('DELETE', `/offices/${o.id}`);
      const rest = offices.filter((x) => x.id !== o.id);
      useGame.setState({ offices: rest });
      if (o.id === office.id && rest[0]) await useGame.getState().openOffice(rest[0].id);
    } catch (e: any) { notify('error', e.message); }
  };

  const share = async () => {
    try {
      const r = await api<{ token: string }>('POST', `/offices/${office.id}/share`);
      setLink(`${location.origin}/?view=${r.token}`);
    } catch (e: any) { notify('error', e.message); }
  };

  const items: [Tab, string][] = admin
    ? [['office', 'Escritório'], ['integration', 'Integração'], ['brand', 'Marca'], ['ops', 'Operação'], ['offices', 'Escritórios'], ['share', 'Link do cliente'], ['view', 'Visual']]
    : [['view', 'Visual']];

  return (
    <Panel title="Ajustes" icon="sliders" wide onClose={() => setPanel(null)}>
      <Tabs value={tab} onChange={setTab} items={items} />
      {tab === 'office' && (
        <div className="stack">
          <p className="muted">Gerencie quem trabalha aqui e como é o espaço.</p>
          <button className="btn primary" onClick={() => setTab('integration')}><Icon name="link" size={15} />Ligar agentes que já existem (reportam atividade)</button>
          <button className="btn" onClick={() => useGame.setState({ editingAgent: null, panel: 'hire' })}><Icon name="plug" size={15} />Cadastrar agente manualmente (API, Ollama, webhook)</button>
          <button className="btn" onClick={() => setPanel('build')}><Icon name="layout" size={15} />Editar salas, móveis e decoração</button>
          <Field label="Trocar o espaço por um modelo pronto">
            <div className="pills">
              {(Object.keys(TEMPLATES) as OfficeTemplate[]).map((t) => (
                <button key={t} className="pill toggle" disabled={busy} title={TEMPLATES[t].hint} onClick={() => applyTemplate(t)}>{TEMPLATES[t].label}</button>
              ))}
            </div>
          </Field>
          <p className="muted small">Para editar ou remover um agente, clique no personagem (ou no nome dele no painel de atividade) e abra a aba Config.</p>
        </div>
      )}
      {tab === 'integration' && <IntegrationTab />}
      {tab === 'brand' && (
        <div className="stack">
          <Field label="Nome da empresa"><input value={brand.companyName} onChange={(e) => setBrand({ ...brand, companyName: e.target.value })} maxLength={32} /></Field>
          <div className="row">
            <label className="photo small">
              {brand.logo ? <img src={brand.logo} alt="Logotipo" /> : <span>Logotipo</span>}
              <input type="file" accept="image/*" hidden onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) try { setBrand({ ...brand, logo: await imageToDataUrl(f, 200) }); } catch (err: any) { notify('error', err.message); }
              }} />
            </label>
            {brand.logo && <button className="btn sm" onClick={() => setBrand({ ...brand, logo: null })}>Remover logotipo</button>}
          </div>
          <Field label="Tema">
            <div className="pills">
              {(Object.keys(THEMES) as Brand['theme'][]).map((t) => (
                <button key={t} className={`pill toggle ${brand.theme === t ? 'on' : ''}`}
                  onClick={() => setBrand({ ...brand, theme: t, primary: THEMES[t].primary, secondary: THEMES[t].secondary, background: THEMES[t].background })}>
                  <i style={{ background: THEMES[t].primary }} />{THEMES[t].label}
                </button>
              ))}
            </div>
          </Field>
          <div className="grid3">
            <Field label="Cor principal"><input type="color" value={brand.primary} onChange={(e) => setBrand({ ...brand, primary: e.target.value })} /></Field>
            <Field label="Cor de apoio"><input type="color" value={brand.secondary} onChange={(e) => setBrand({ ...brand, secondary: e.target.value })} /></Field>
            <Field label="Fundo"><input type="color" value={brand.background} onChange={(e) => setBrand({ ...brand, background: e.target.value })} /></Field>
          </div>
          <p className="muted small">Letreiros, telões, uniformes e neons do escritório seguem a marca. Nomes dos departamentos e decoração são editados no modo Construir.</p>
          <button className="btn primary" disabled={busy} onClick={() => patch({ brand }, 'Marca atualizada.')}>Salvar marca</button>
        </div>
      )}
      {tab === 'ops' && (
        <div className="stack">
          <button className="btn" onClick={() => setPanel('news')}><Icon name="newspaper" size={15} />Abrir a redação (pautas, matérias e publicação)</button>
          <label className="check"><input type="checkbox" checked={settings.requireApproval} onChange={(e) => setSettings({ ...settings, requireApproval: e.target.checked })} /> Exigir aprovação humana antes de publicar</label>
          <label className="check"><input type="checkbox" checked={settings.autoPipeline} onChange={(e) => setSettings({ ...settings, autoPipeline: e.target.checked })} /> Redação autônoma: buscar pautas sozinha</label>
          <Field label="Intervalo entre pautas automáticas (minutos)">
            <input type="number" min={5} max={1440} value={settings.pipelineIntervalMin} onChange={(e) => setSettings({ ...settings, pipelineIntervalMin: Math.max(5, +e.target.value || 30) })} />
          </Field>
          <label className="check"><input type="checkbox" checked={settings.socialChat} onChange={(e) => setSettings({ ...settings, socialChat: e.target.checked })} /> Agentes ociosos conversam entre si</label>
          <label className="check"><input type="checkbox" checked={settings.freeRoam !== false} onChange={(e) => setSettings({ ...settings, freeRoam: e.target.checked })} /> Agentes ociosos circulam pelo escritório (copa, recepção, visitar colegas)</label>
          <p className="muted small">Atenção: redação autônoma e conversas entre agentes chamam as IAs sozinhas e consomem tokens/créditos dos provedores conectados.</p>
          <Field label="Nome da cidade (letreiro de boas-vindas na frente do parque)"><input value={settings.cityName ?? 'Fantom City'} maxLength={24} onChange={(e) => setSettings({ ...settings, cityName: e.target.value })} /></Field>
          <Field label="Feeds RSS do pesquisador (um por linha)"><textarea rows={4} value={feeds} onChange={(e) => setFeeds(e.target.value)} /></Field>
          <button className="btn primary" disabled={busy}
            onClick={() => patch({ settings: { ...settings, feeds: feeds.split('\n').map((x) => x.trim()).filter(Boolean) } }, 'Operação atualizada.')}>Salvar operação</button>
        </div>
      )}
      {tab === 'offices' && (
        <div className="stack">
          {offices.map((o) => (
            <div key={o.id} className="row-item">
              <span className="logo-dot" style={{ background: o.brand.primary }} />
              <div><b>{o.brand.companyName}</b><div className="muted small">{o.layout.rooms.length} salas{o.id === office.id ? ' · aberto agora' : ''}</div></div>
              {o.id !== office.id && <button className="btn sm" onClick={() => useGame.getState().openOffice(o.id)}>Abrir</button>}
              {offices.length > 1 && <button className="btn sm danger" onClick={() => removeOffice(o)}>Excluir</button>}
            </div>
          ))}
          <form className="row" onSubmit={(e) => { e.preventDefault(); createOffice(); }}>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nome da nova empresa" maxLength={32} />
            <select value={template} onChange={(e) => setTemplate(e.target.value as OfficeTemplate)} aria-label="Modelo do escritório">
              {(Object.keys(TEMPLATES) as OfficeTemplate[]).map((t) => <option key={t} value={t}>{TEMPLATES[t].label}</option>)}
            </select>
            <button className="btn primary" disabled={busy || !newName.trim()}>Criar escritório</button>
          </form>
          <p className="muted small">Cada escritório tem agentes, layout, marca e redação independentes.</p>
        </div>
      )}
      {tab === 'share' && (
        <div className="stack">
          <p>Gere um link <b>somente leitura</b> para o cliente acompanhar os agentes deste escritório pelo celular ou computador. Ele não consegue contratar, construir, aprovar nem conversar.</p>
          <button className="btn primary" onClick={share}>Gerar link de visitante</button>
          {link && (
            <>
              <input readOnly value={link} onFocus={(e) => e.target.select()} />
              <button className="btn sm" onClick={() => navigator.clipboard?.writeText(link).then(() => notify('success', 'Link copiado.'))}>Copiar</button>
              {location.hostname === 'localhost' && <p className="warn">Este endereço é <code>localhost</code> e só abre neste computador. Para o cliente acessar de fora, hospede o sistema ou abra pelo IP da sua rede.</p>}
            </>
          )}
          {session?.authRequired === false && <p className="warn">O servidor está em <b>modo local sem senha</b>: qualquer pessoa que alcançar o endereço principal entra como administrador. Defina <code>ADMIN_PASSWORD</code> no <code>server/.env</code> antes de expor na internet.</p>}
        </div>
      )}
      {tab === 'view' && (
        <div className="stack">
          <Field label="Qualidade gráfica" hint="“Leve” desliga sombras, brilho e luzes por sala. Indicada para celular.">
            <div className="pills">
              <button className={`pill toggle ${quality === 'high' ? 'on' : ''}`} onClick={() => useGame.setState({ quality: 'high' })}>Alta</button>
              <button className={`pill toggle ${quality === 'low' ? 'on' : ''}`} onClick={() => useGame.setState({ quality: 'low' })}>Leve</button>
            </div>
          </Field>
          <Field label="Paredes">
            <div className="pills">
              <button className={`pill toggle ${walls === 'cutaway' ? 'on' : ''}`} onClick={() => useGame.setState({ walls: 'cutaway' })}>Corte automático</button>
              <button className={`pill toggle ${walls === 'up' ? 'on' : ''}`} onClick={() => useGame.setState({ walls: 'up' })}>Erguidas</button>
              <button className={`pill toggle ${walls === 'down' ? 'on' : ''}`} onClick={() => useGame.setState({ walls: 'down' })}>Baixas</button>
            </div>
          </Field>
          <Field label="Cenário" hint="Mostra o escritório como o último andar de um prédio, com a cidade e o trânsito em volta.">
            <div className="pills">
              <button className={`pill toggle ${city ? 'on' : ''}`} onClick={() => useGame.setState({ city: true })}>Prédio e cidade</button>
              <button className={`pill toggle ${!city ? 'on' : ''}`} onClick={() => useGame.setState({ city: false })}>Só o escritório</button>
            </div>
          </Field>
          <p className="muted small">Câmera: arraste para mover, roda do mouse ou pinça para zoom, botão direito (ou dois dedos) para girar.</p>
          {session?.authRequired && admin && <button className="btn" onClick={() => { setToken(''); location.reload(); }}>Sair</button>}
        </div>
      )}
    </Panel>
  );
}
