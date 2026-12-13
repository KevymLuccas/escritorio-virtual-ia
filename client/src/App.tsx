import { Component, useEffect, useState, type ReactNode } from 'react';
import { api, setToken } from './game/api.ts';
import { useGame } from './game/store.ts';
import { OfficeScene } from './scene/OfficeScene.tsx';
import { tagLayer } from './scene/Agents.tsx';
import { ActivityPanel } from './ui/ActivityPanel.tsx';
import { Hud } from './ui/Hud.tsx';
import { AgentPanel } from './ui/AgentPanel.tsx';
import { HireWizard } from './ui/HireWizard.tsx';
import { BuildMenu } from './ui/BuildMenu.tsx';
import { NewsPanel } from './ui/NewsPanel.tsx';
import { TalksPanel } from './ui/TalksPanel.tsx';
import { SettingsPanel } from './ui/SettingsPanel.tsx';
import { SecurityPanel } from './ui/SecurityPanel.tsx';

/** Se o WebGL falhar, a interface continua utilizável e explica o problema. */
class SceneBoundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(e: Error) { return { error: e.message }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="splash">
        <h1>Não foi possível iniciar o 3D</h1>
        <p>{this.state.error}</p>
        <p className="muted">Verifique se o navegador tem WebGL/aceleração de hardware ativos e recarregue a página.</p>
      </div>
    );
  }
}

function Login() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async () => {
    try {
      const r = await api<{ token: string }>('POST', '/auth/login', { password });
      setToken(r.token);
      await useGame.getState().boot();
    } catch (e: any) { setError(e.message); }
  };
  return (
    <div className="splash">
      <form className="login" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <h1>Escritório Virtual de IA</h1>
        <p className="muted">Informe a senha de administrador.</p>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus placeholder="Senha" />
        {error && <p className="bad">{error}</p>}
        <button className="btn primary">Entrar</button>
      </form>
    </div>
  );
}

export function App() {
  const office = useGame((s) => s.office);
  const needLogin = useGame((s) => s.needLogin);
  const bootError = useGame((s) => s.bootError);
  const panel = useGame((s) => s.panel);
  const selected = useGame((s) => s.selectedAgent);
  const editing = useGame((s) => s.editingAgent);

  useEffect(() => { useGame.getState().boot(); }, []);
  useEffect(() => {
    if (!office) return;
    const st = document.documentElement.style;
    st.setProperty('--p', office.brand.primary);
    st.setProperty('--s', office.brand.secondary);
    st.setProperty('--bg', office.brand.background);
    document.title = `${office.brand.companyName} — Escritório Virtual de IA`;
  }, [office?.brand]);

  if (needLogin) return <Login />;
  if (bootError) {
    return (
      <div className="splash">
        <h1>Sem conexão com o servidor</h1>
        <p>{bootError}</p>
        <button className="btn primary" onClick={() => useGame.getState().boot()}>Tentar de novo</button>
      </div>
    );
  }
  if (!office) return <div className="splash"><div className="loader" /><p className="muted">Abrindo o escritório…</p></div>;

  return (
    <div className="game">
      <div className="tag-layer" ref={tagLayer} />
      <SceneBoundary><OfficeScene /></SceneBoundary>
      <ActivityPanel />
      <Hud />
      {panel === 'build' && <BuildMenu />}
      {panel === 'hire' && <HireWizard key={editing ?? 'new'} />}
      {panel === 'news' && <NewsPanel />}
      {panel === 'talks' && <TalksPanel />}
      {panel === 'security' && <SecurityPanel key={office.id} />}
      {panel === 'settings' && <SettingsPanel key={office.id} />}
      {selected && panel !== 'build' && panel !== 'hire' && <AgentPanel />}
    </div>
  );
}
