import { useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Agent, AgentInput, Appearance, Duty, ProviderKind } from '../../../shared/types.ts';
import { DUTY_LABEL, HIRE_COST, maxAgentsForLevel } from '../../../shared/types.ts';
import { api } from '../game/api.ts';
import { useGame } from '../game/store.ts';
import { Character, DEFAULT_APPEARANCE, type Pose } from '../scene/Character.tsx';
import { Field, Panel, appearanceFromPhoto, fmtMoney, imageToDataUrl } from './common.tsx';
import { Icon } from './icons.tsx';

const PROVIDERS: { id: ProviderKind; label: string; help: string; model: string; needsUrl: boolean; needsKey: boolean }[] = [
  { id: 'external', label: 'Agente externo — reporta a própria atividade', help: 'O agente já trabalha em outro sistema e envia eventos para o escritório (Ajustes → Integração). Use o mesmo nome que ele envia.', model: '', needsUrl: false, needsKey: false },
  { id: 'webhook', label: 'Webhook — agente que já existe', help: 'Conecta um agente seu que já roda em outro sistema (n8n, API própria, outro Claude). O escritório envia a tarefa por HTTP POST e mostra a resposta.', model: '', needsUrl: true, needsKey: false },
  { id: 'anthropic', label: 'Anthropic (Claude)', help: 'Usa a API da Anthropic direto. Precisa de uma chave de API.', model: 'claude-sonnet-5-5', needsUrl: false, needsKey: true },
  { id: 'openai', label: 'OpenAI-compatível', help: 'OpenAI, OpenRouter, Groq, LM Studio… Informe a URL base se não for a OpenAI.', model: 'gpt-4o-mini', needsUrl: false, needsKey: true },
  { id: 'ollama', label: 'Ollama (local)', help: 'Modelo rodando no seu computador. Padrão: http://localhost:11434', model: 'llama3.1', needsUrl: false, needsKey: false },
  { id: 'demo', label: 'Demonstração (sem IA)', help: 'Respostas roteirizadas, sinalizadas como demonstração. Serve só para testar o escritório.', model: '', needsUrl: false, needsKey: false },
];

const SKINS = ['#f6d7c3', '#e0ac69', '#c68642', '#8d5524', '#5c3a21'];
const HAIRS = ['#15100c', '#2b1d14', '#6b4423', '#b8860b', '#d9d9d9', '#f5b942', '#ef4444', '#22d3ee'];
const CLOTHES = ['#d97706', '#1f2937', '#0ea5e9', '#e11d48', '#f59e0b', '#10b981', '#f8fafc', '#111827'];

function Spin({ appearance, accent }: { appearance: Appearance; accent: string }) {
  const pose = useRef<Pose>({ anim: 'stand', phase: 0 });
  const g = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (g.current) g.current.rotation.y += dt * 0.6; });
  return <group ref={g} position={[0, -0.85, 0]}><Character appearance={appearance} accent={accent} pose={pose} /></group>;
}

function Preview({ appearance, accent }: { appearance: Appearance; accent: string }) {
  return (
    <Canvas className="preview" camera={{ position: [0, 0.5, 3.1], fov: 34 }} dpr={[1, 1.5]}>
      <ambientLight intensity={1.1} />
      <directionalLight position={[2, 4, 3]} intensity={1.8} />
      <pointLight position={[-2, 1, 2]} color={accent} intensity={8} />
      <Spin appearance={appearance} accent={accent} />
    </Canvas>
  );
}

function Swatches({ value, colors, onChange }: { value: string; colors: string[]; onChange: (c: string) => void }) {
  return (
    <div className="swatches">
      {colors.map((c) => <button key={c} type="button" className={c === value ? 'on' : ''} style={{ background: c }} onClick={() => onChange(c)} aria-label={c} />)}
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} title="Outra cor" />
    </div>
  );
}

function initial(a: Agent | undefined, firstRoom: string): AgentInput {
  if (a) {
    return {
      name: a.name, photo: a.photo, role: a.role, specialty: a.specialty, personality: a.personality, backstory: a.backstory,
      goals: a.goals, department: a.department, duties: a.duties, appearance: a.appearance, permissions: a.permissions,
      connection: { provider: a.connection.provider, model: a.connection.model, baseUrl: a.connection.baseUrl, secretEnv: a.connection.secretEnv },
    };
  }
  return {
    name: '', photo: null, role: '', specialty: '', personality: '', backstory: '', goals: '', department: firstRoom, duties: [],
    appearance: { ...DEFAULT_APPEARANCE },
    connection: { provider: 'webhook', model: '', baseUrl: '', secretEnv: '' },
    permissions: { canPublish: false, canChatWithAgents: true, canUseWeb: true },
  };
}

export function HireWizard() {
  const office = useGame((s) => s.office)!;
  const editingId = useGame((s) => s.editingAgent);
  const existing = useGame((s) => (editingId ? s.agents[editingId] : undefined));
  const count = useGame((s) => Object.keys(s.agents).length);
  const notify = useGame((s) => s.notify);
  const setPanel = useGame((s) => s.setPanel);
  const [f, setF] = useState<AgentInput>(() => initial(existing, office.layout.rooms[0]?.id ?? ''));
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const up = (p: Partial<AgentInput>) => setF((x) => ({ ...x, ...p }));
  const upA = (p: Partial<Appearance>) => setF((x) => ({ ...x, appearance: { ...x.appearance, ...p } }));
  const upC = (p: Partial<AgentInput['connection']>) => setF((x) => ({ ...x, connection: { ...x.connection, ...p } }));
  const prov = PROVIDERS.find((p) => p.id === f.connection.provider)!;
  const limit = maxAgentsForLevel(office.stats.level);
  const blocked = !existing && (count >= limit ? `Limite de ${limit} agentes no nível ${office.stats.level}. Publique matérias para subir de nível.`
    : office.stats.money < HIRE_COST ? `Dinheiro insuficiente (custa ${fmtMoney(HIRE_COST)}).` : '');

  const onPhoto = async (file?: File) => {
    if (!file) return;
    try {
      const photo = await imageToDataUrl(file);
      up({ photo });
      upA(await appearanceFromPhoto(photo));
      notify('info', 'Cores de cabelo, pele e roupa aproximadas da foto. Ajuste os detalhes abaixo.');
    } catch (e: any) { notify('error', e.message); }
  };

  const submit = async () => {
    if (!f.name.trim() || !f.role.trim()) return notify('warning', 'Informe pelo menos nome e cargo.');
    if (prov.needsUrl && !f.connection.baseUrl.trim()) return notify('warning', 'Informe a URL do webhook do agente.');
    setBusy(true);
    try {
      const body: AgentInput = { ...f, connection: { ...f.connection, ...(secret ? { secret } : {}) } };
      const agent = existing
        ? await api<Agent>('PATCH', `/agents/${existing.id}`, body)
        : await api<Agent>('POST', `/offices/${office.id}/agents`, body);
      useGame.setState((s) => ({ agents: { ...s.agents, [agent.id]: agent } }));
      const h = await api<{ ok: boolean; detail: string }>('POST', `/agents/${agent.id}/test`).catch((e) => ({ ok: false, detail: e.message as string }));
      notify(h.ok ? 'success' : 'warning', `${agent.name} ${existing ? 'atualizado' : 'conectado'}. Conexão: ${h.detail}`);
      setPanel(null);
      useGame.getState().selectAgent(agent.id);
    } catch (e: any) { notify('error', e.message); } finally { setBusy(false); }
  };

  return (
    <Panel title={existing ? `Editar ${existing.name}` : 'Conectar agente'} icon="plug" wide onClose={() => setPanel(null)}
      footer={<>
        {blocked ? <span className="bad">{blocked}</span> : <span />}
        <button className="btn primary" disabled={busy || !!blocked} onClick={submit}>{busy ? 'Salvando…' : existing ? 'Salvar alterações' : 'Conectar agente'}</button>
      </>}>
      <div className="hire">
        <aside>
          <Preview appearance={f.appearance} accent={office.brand.primary} />
          <label className="photo">
            {f.photo ? <img src={f.photo} alt="Foto do agente" /> : <span className="photo-empty"><Icon name="camera" size={20} />Enviar foto</span>}
            <input type="file" accept="image/*" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          </label>
          {f.photo && <button className="btn sm" onClick={() => appearanceFromPhoto(f.photo!).then(upA)}>Reaproximar da foto</button>}
          <p className="muted small">A foto aparece no perfil e serve de referência de cores para o personagem 3D. Geração de rosto 3D por IA ainda não está conectada.</p>
        </aside>
        <div className="stack">
          <h3>Identidade</h3>
          <div className="grid2">
            <Field label="Nome"><input value={f.name} onChange={(e) => up({ name: e.target.value })} maxLength={40} /></Field>
            <Field label="Cargo"><input value={f.role} onChange={(e) => up({ role: e.target.value })} placeholder="ex.: Editora-chefe" /></Field>
            <Field label="Especialidade"><input value={f.specialty} onChange={(e) => up({ specialty: e.target.value })} /></Field>
            <Field label="Departamento">
              <select value={f.department} onChange={(e) => up({ department: e.target.value })}>
                {office.layout.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Personalidade"><textarea rows={2} value={f.personality} onChange={(e) => up({ personality: e.target.value })} placeholder="Como fala, como reage, traços marcantes" /></Field>
          <Field label="História"><textarea rows={2} value={f.backstory} onChange={(e) => up({ backstory: e.target.value })} /></Field>
          <Field label="Objetivos"><textarea rows={2} value={f.goals} onChange={(e) => up({ goals: e.target.value })} /></Field>

          <h3>Aparência</h3>
          <div className="grid2">
            <Field label="Cabelo">
              <select value={f.appearance.hair} onChange={(e) => upA({ hair: e.target.value as Appearance['hair'] })}>
                <option value="short">Curto</option><option value="long">Longo</option><option value="bun">Coque</option>
                <option value="spiky">Espetado</option><option value="cap">Boné</option><option value="bald">Careca</option>
              </select>
            </Field>
            <Field label="Acessório">
              <select value={f.appearance.accessory} onChange={(e) => upA({ accessory: e.target.value as Appearance['accessory'] })}>
                <option value="none">Nenhum</option><option value="glasses">Óculos</option><option value="headphones">Fones</option><option value="badge">Crachá</option>
              </select>
            </Field>
            <Field label="Porte">
              <select value={f.appearance.build} onChange={(e) => upA({ build: e.target.value as Appearance['build'] })}>
                <option value="slim">Esguio</option><option value="regular">Médio</option><option value="broad">Forte</option>
              </select>
            </Field>
            <label className="check"><input type="checkbox" checked={f.appearance.uniform} onChange={(e) => upA({ uniform: e.target.checked })} /> Uniforme na cor da marca</label>
          </div>
          <Field label="Pele"><Swatches value={f.appearance.skin} colors={SKINS} onChange={(skin) => upA({ skin })} /></Field>
          <Field label="Cor do cabelo"><Swatches value={f.appearance.hairColor} colors={HAIRS} onChange={(hairColor) => upA({ hairColor })} /></Field>
          <Field label="Roupa de cima"><Swatches value={f.appearance.top} colors={CLOTHES} onChange={(top) => upA({ top })} /></Field>
          <Field label="Roupa de baixo"><Swatches value={f.appearance.bottom} colors={CLOTHES} onChange={(bottom) => upA({ bottom })} /></Field>

          <h3>Conexão com a IA</h3>
          <Field label="Provedor" hint={prov.help}>
            <select value={f.connection.provider} onChange={(e) => {
              const p = PROVIDERS.find((x) => x.id === e.target.value)!;
              upC({ provider: p.id, model: p.model });
            }}>
              {PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </Field>
          {prov.id !== 'demo' && prov.id !== 'external' && (
            <div className="grid2">
              {prov.id !== 'webhook' && <Field label="Modelo"><input value={f.connection.model} onChange={(e) => upC({ model: e.target.value })} /></Field>}
              {prov.id !== 'anthropic' && (
                <Field label={prov.id === 'webhook' ? 'URL do webhook' : 'URL base (opcional)'}>
                  <input value={f.connection.baseUrl} onChange={(e) => upC({ baseUrl: e.target.value })} placeholder={prov.id === 'webhook' ? 'https://…/meu-agente' : ''} />
                </Field>
              )}
              {prov.id !== 'ollama' && (
                <Field label={prov.id === 'webhook' ? 'Token (opcional)' : 'Chave de API'} hint={existing?.connection.hasSecret ? 'Já existe uma chave salva. Deixe em branco para manter.' : 'Fica cifrada no servidor e nunca volta para o navegador.'}>
                  <input type="password" autoComplete="new-password" value={secret} onChange={(e) => setSecret(e.target.value)} />
                </Field>
              )}
              {prov.id !== 'ollama' && (
                <Field label="…ou variável de ambiente" hint="Nome de uma variável do .env do servidor.">
                  <input value={f.connection.secretEnv} onChange={(e) => upC({ secretEnv: e.target.value })} placeholder="ex.: ANTHROPIC_API_KEY" />
                </Field>
              )}
            </div>
          )}

          <h3>Responsabilidades na redação</h3>
          <div className="pills">
            {(Object.keys(DUTY_LABEL) as Duty[]).map((d) => (
              <button key={d} type="button" className={`pill toggle ${f.duties.includes(d) ? 'on' : ''}`}
                onClick={() => up({ duties: f.duties.includes(d) ? f.duties.filter((x) => x !== d) : [...f.duties, d] })}>{DUTY_LABEL[d]}</button>
            ))}
          </div>
          <h3>Permissões</h3>
          <label className="check"><input type="checkbox" checked={f.permissions.canUseWeb} onChange={(e) => up({ permissions: { ...f.permissions, canUseWeb: e.target.checked } })} /> Pode buscar notícias em feeds/web</label>
          <label className="check"><input type="checkbox" checked={f.permissions.canChatWithAgents} onChange={(e) => up({ permissions: { ...f.permissions, canChatWithAgents: e.target.checked } })} /> Pode conversar com outros agentes</label>
          <label className="check"><input type="checkbox" checked={f.permissions.canPublish} onChange={(e) => up({ permissions: { ...f.permissions, canPublish: e.target.checked } })} /> Pode publicar sem aprovação humana</label>
        </div>
      </div>
    </Panel>
  );
}
