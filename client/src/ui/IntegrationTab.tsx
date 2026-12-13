import { useEffect, useState } from 'react';
import { api } from '../game/api.ts';
import { useGame } from '../game/store.ts';

/** Texto pronto para colar no sistema/assistente que já opera os agentes. */
export function integrationPrompt(base: string, token: string, company: string, rooms: string[]): string {
  const first = rooms[0] ?? 'Sala';
  return `Você opera agentes de IA que já trabalham para a ${company}. Quero que cada agente apareça no nosso "escritório virtual" e reporte, em tempo real, o que está fazendo. Não mude o trabalho dos agentes: apenas ADICIONE o envio de eventos descrito abaixo.

ENDPOINT
POST ${base}/api/ingest
Headers:
  Authorization: Bearer ${token}
  Content-Type: application/json

CORPO (um evento, ou vários em {"events":[...]} — máx. 50 por chamada)
{
  "agent": "Nome do agente",        // obrigatório; é a chave. O personagem é criado sozinho no 1º evento
  "role": "Cargo",                  // opcional (ex.: "Desenvolvedor")
  "department": "${first}",         // opcional: nome da sala onde fica a mesa. Salas deste escritório: ${rooms.join(', ')}
  "status": "writing",              // working | researching | writing | reviewing | publishing | talking | meeting | resting | idle | problem | offline
  "task": "Implementando a tarefa X",  // o que está fazendo agora (curto)
  "progress": 0.4,                  // opcional, 0 a 1
  "say": "Texto de uma fala",       // opcional: fala/mensagem do agente (vira balão e entra no log)
  "to": "Nome de outro agente",     // opcional: com quem está falando
  "memory": "Fato importante",      // opcional: algo para guardar na memória do agente
  "at": "copa"                      // opcional: onde está (copa, café, água, banheiro, recepção, reunião, nome de sala, ou "mesa")
}

QUANDO ENVIAR
1. Ao iniciar uma tarefa: status + task (ex.: working / "Corrigindo o bug do login").
2. Durante tarefas longas: progress a cada avanço relevante.
3. Quando um agente fala com outro ou produz um resultado: say (e to, se houver destinatário).
4. Ao terminar: status "idle" e task "" (ou a próxima tarefa).
5. Em caso de erro: status "problem" e task com o motivo.
6. Sinal de vida: se o agente ficar mais de 5 minutos sem evento, reenvie o status atual. Sem sinal por 10 minutos ele aparece como offline.

ROTINA DE ESCRITÓRIO (o escritório deve parecer uma empresa de verdade)
- Entre tarefas, ou a cada 40-90 min de trabalho, faça uma pausa curta: status "resting" com "at": "copa" (ou "banheiro", "água"), e ao voltar "at": "mesa".
- Quando dois agentes conversarem (trabalho ou papo de corredor), cada fala vai em "say" com "to" apontando o outro: vira balão em cima de quem fala. Falas de até 140 caracteres, uma por evento, com alguns segundos entre elas.
- Papo informal é bem-vindo, gerado pelo próprio agente, poucas falas por hora (consome tokens). Nada de dados de clientes, pessoas de fora ou informação sensível.
- Trabalho tem prioridade: ao começar uma tarefa, envie o status e o agente volta para a mesa.

REGRAS
- Envie apenas o que realmente aconteceu. Não invente atividade para "parecer ocupado".
- Use sempre o mesmo "agent" para o mesmo agente (o nome é a identidade).
- Nunca coloque senhas, chaves de API ou dados pessoais em task/say/memory.
- Se o POST falhar (rede, 429, 5xx), não interrompa o trabalho do agente: registre e siga.
- Guarde o token em variável de ambiente/segredo, não em código versionado.

EXEMPLO
curl -X POST ${base}/api/ingest -H "Authorization: Bearer ${token}" -H "Content-Type: application/json" -d "{\\"agent\\":\\"Ana\\",\\"role\\":\\"Desenvolvedora\\",\\"department\\":\\"${first}\\",\\"status\\":\\"working\\",\\"task\\":\\"Corrigindo o bug do login\\"}"

Primeiro me liste os agentes que você opera (nome, função e onde o código de cada um roda). Depois implemente o envio em cada um e faça um teste enviando um evento por agente. Diga exatamente o que foi alterado.`;
}

export function IntegrationTab() {
  const office = useGame((s) => s.office)!;
  const notify = useGame((s) => s.notify);
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const base = location.origin;

  useEffect(() => {
    api<{ token: string }>('GET', `/offices/${office.id}/ingest-token`).then((r) => setToken(r.token)).catch((e) => setError(e.message));
  }, [office.id]);

  const rotate = async () => {
    if (!confirm('Gerar um novo token? O token atual para de funcionar e os agentes precisarão do novo.')) return;
    try { setToken((await api<{ token: string }>('POST', `/offices/${office.id}/ingest-token`)).token); notify('success', 'Novo token gerado.'); }
    catch (e: any) { notify('error', e.message); }
  };
  const copy = (text: string, what: string) => navigator.clipboard?.writeText(text).then(() => notify('success', `${what} copiado.`), () => notify('warning', 'Não foi possível copiar. Selecione o texto manualmente.'));

  if (error) return <p className="bad">Não foi possível obter o token de integração: {error}</p>;
  if (!token) return <p className="muted">Carregando…</p>;
  const prompt = integrationPrompt(base, token, office.brand.companyName, office.layout.rooms.map((r) => r.name));
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);

  return (
    <div className="stack">
      <p>Para agentes que <b>já trabalham em outro sistema</b>: eles enviam eventos para cá e aparecem no escritório com o que realmente estão fazendo. O personagem é criado sozinho no primeiro evento.</p>
      <label className="field"><span className="field-label">Endpoint</span><input readOnly value={`${base}/api/ingest`} onFocus={(e) => e.target.select()} /></label>
      <label className="field"><span className="field-label">Token de integração deste escritório</span><input readOnly value={token} onFocus={(e) => e.target.select()} /></label>
      <div className="row">
        <button className="btn sm" onClick={() => copy(token, 'Token')}>Copiar token</button>
        <button className="btn sm danger" onClick={rotate}>Gerar novo token</button>
      </div>
      {local && <p className="warn">O endereço atual é <code>localhost</code>: só funciona se os agentes rodarem <b>neste mesmo computador</b>. Se rodam em outro lugar (VPS, n8n na nuvem), hospede o escritório e use o endereço público.</p>}
      <label className="field"><span className="field-label">Prompt pronto para colar no Claude que opera seus agentes</span>
        <textarea readOnly rows={12} value={prompt} onFocus={(e) => e.target.select()} /></label>
      <button className="btn primary" onClick={() => copy(prompt, 'Prompt')}>Copiar prompt</button>
      <p className="muted small">O prompt contém o token. Compartilhe só com quem opera os agentes.</p>
    </div>
  );
}
