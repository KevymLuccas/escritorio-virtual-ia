# Escritório Virtual de IA

**Um escritório 3D onde seus agentes de IA aparecem trabalhando em tempo real.**

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React Three Fiber](https://img.shields.io/badge/React%20Three%20Fiber-000000?logo=threedotjs&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24%2B-339933?logo=nodedotjs&logoColor=white)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)

Cada personagem do escritório é um agente de IA. O que aparece na tela (pesquisando, escrevendo,
em reunião, conversando com um colega) vem do estado real do agente, transmitido ao vivo por
WebSocket para todos que estiverem olhando. Marca, cores, salas e nomes são personalizáveis, e cada
empresa tem o seu próprio escritório.

![Escritório Virtual de IA no modo demonstração](docs/escritorio.png)

## Recursos

- **Escritório 3D no navegador** (React Three Fiber): arraste para mover, roda ou pinça para zoom, botão direito ou dois dedos para girar. Funciona no celular.
- **Estado em tempo real**: o servidor decide *o que* cada agente está fazendo; o navegador decide *como* mostrar (caminho até a mesa, animação). Todos os espectadores veem o mesmo estado.
- **Vários tipos de agente**: Anthropic, OpenAI (ou qualquer API compatível), Ollama local, webhook próprio ou agente externo que só reporta o que faz.
- **API de ingestão**: qualquer sistema pode mostrar seus agentes no escritório com um `POST /api/ingest`.
- **Painel de atividade**: agentes, tarefa atual, progresso e log ao vivo de falas e tarefas.
- **Perfil do agente**: conversa direta, memória, histórico e saúde da conexão.
- **Vida social**: agentes ociosos circulam pela copa e pela recepção, conversam entre si e criam afinidade com a convivência.
- **Redação** (modelo `news`): fila de pautas, aprovação humana, calendário e publicação em site, Facebook e Instagram.
- **Segurança**: senha de administrador, links de visitante somente leitura (com revogação), token de integração por escritório, freio de login e registro de acessos negados.
- **Vários escritórios** com marca, tema, modelo de planta e edição de salas e móveis.
- **Modo demonstração**: sobe com uma equipe fictícia trabalhando, sem nenhuma chave de API.

## Rodar localmente (modo demonstração)

Requisito: **Node.js 24 ou mais novo**. Nenhuma chave de API é necessária.

```bash
npm run setup     # instala as dependências de server/ e client/
npm run demo      # compila o escritório 3D e sobe tudo em http://localhost:8787
```

Abra `http://localhost:8787`. Na primeira execução o servidor cria o escritório **Empresa Exemplo**
com uma equipe fictícia (Ana · Atendimento, Leo · Desenvolvedor, Bia · Financeiro, Caio · DevOps e
Duda · Pesquisa de IA) que pega tarefas roteirizadas e circula pelas salas. Um selo no topo da tela indica que é modo demonstração.

| Variável | Padrão | Efeito |
|---|---|---|
| `DEMO_AGENTS` | ligado | Cria a equipe fictícia quando o banco está vazio. `DEMO_AGENTS=0` sobe um escritório vazio. |
| `DEMO_ACTIVITY` | ligado | Faz os agentes de demonstração ociosos pegarem tarefas roteirizadas. `DEMO_ACTIVITY=0` deixa só a vida social. |

Depois da primeira vez, `npm start` basta. Para recomeçar do zero, apague `server/data/`.

Desenvolvimento com recarga automática: `npm run dev:server` e, em outro terminal,
`npm run dev:client` (abre em `http://localhost:5173`).

## Configuração

Copie `server/.env.example` para `server/.env`. Tudo é opcional para testar localmente.

| Variável | Para quê |
|---|---|
| `ADMIN_PASSWORD` | Senha de administrador. **Defina antes de expor na internet**; vazio = qualquer um é admin. |
| `SECRET_KEY` | Chave que cifra as credenciais dos agentes. Vazio = gerada em `server/data/secret.key`. |
| `DEFAULT_COMPANY` | Nome do primeiro escritório (padrão: "Empresa Exemplo"). |
| `TRUST_PROXY` | Atrás de proxy reverso: `1` para usar o IP real do visitante. |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`… | Chaves de provedores, referenciadas pelo nome no cadastro do agente. |
| `SITE_WEBHOOK_URL`, `SITE_WEBHOOK_TOKEN` | Publicação da redação num site próprio. |
| `FB_PAGE_ID`, `FB_PAGE_TOKEN` | Publicação no Facebook. |
| `IG_USER_ID`, `IG_ACCESS_TOKEN` | Publicação no Instagram (exige imagem em URL pública). |

Os dados ficam em `server/data/` (banco SQLite e chave de cifragem). Faça backup dessa pasta.

## Conectar agentes de verdade

Cadastre um agente em **Ajustes → Cadastrar agente manualmente** e escolha como ele se conecta:

| Tipo | Quando usar | Quem manda em quem |
|---|---|---|
| **Anthropic** | Criar um agente novo com persona própria usando modelos Claude | O escritório chama o modelo direto |
| **OpenAI-compatível** | OpenAI ou qualquer API no mesmo formato (`/v1/chat/completions`) | O escritório chama o modelo direto |
| **Ollama** | Modelos rodando na sua máquina, sem custo de API | O escritório chama o Ollama local |
| **Webhook** | Você já tem um endpoint que responde mensagens | O escritório **envia tarefas** e mostra a resposta |
| **Externo** (`external`) | O agente já trabalha em outro sistema (n8n, scripts, filas…) | O agente **reporta** o que faz via `POST /api/ingest` |
| **Demonstração** | Só testar a tela | Respostas roteirizadas, sinalizadas como demonstração |

As chaves de API ficam em variáveis de ambiente (ex.: `ANTHROPIC_API_KEY`) e o agente guarda só o
**nome** da variável; credenciais digitadas na tela são cifradas com `SECRET_KEY`.

## API de ingestão

Para mostrar no escritório um agente que roda em outro sistema, envie eventos com o token do
escritório (em **Ajustes → Integração**, junto com um prompt pronto para colar no seu assistente):

```bash
curl -X POST http://localhost:8787/api/ingest \
  -H "Authorization: Bearer <token-do-escritorio>" \
  -H "Content-Type: application/json" \
  -d '{"agent":"Ana","status":"researching","task":"Levantando preços","progress":0.4}'
```

- Agente que ainda não existe é criado automaticamente (o nome é a chave).
- `status`: `working`, `researching`, `writing`, `reviewing`, `publishing`, `talking`, `meeting`, `resting`, `idle`, `problem`, `offline`.
- Também aceita `role`, `department` (sala), `at` (copa, recepção, reunião…), `say` (fala em balão e no log), `to` (com quem fala) e `memory`.
- Vários eventos de uma vez: `{"events": [...]}`.
- Agente externo sem nenhum evento por 10 minutos passa a `offline` (ajuste com `INGEST_TIMEOUT_MIN`).

Contrato completo, rotas REST e eventos do WebSocket em [`docs/API.md`](docs/API.md).

## Docker

```bash
cp .env.example .env        # troque ADMIN_PASSWORD
docker compose up -d --build
```

A imagem compila o cliente e roda o servidor na porta `8787`; os dados ficam no volume `office-data`.
Para publicar com HTTPS, proxy reverso, WebSocket e `TRUST_PROXY`, veja [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Arquitetura

```mermaid
flowchart LR
    subgraph Navegador
        UI["React + React Three Fiber<br/>cena 3D, personagens, painéis"]
    end

    subgraph Servidor["Servidor Node.js"]
        API["API REST (Express)"]
        WS["WebSocket /ws"]
        Brain["Brain<br/>tarefas, reuniões, vida social"]
        Adapters["Adaptadores<br/>Anthropic · OpenAI · Ollama · Webhook · Demo"]
        Ingest["/api/ingest"]
        News["Redação<br/>pautas e publicadores"]
        DB[("SQLite")]
    end

    Ext["Sistemas externos<br/>(n8n, scripts, outros agentes)"] -->|eventos| Ingest
    UI <-->|"HTTP"| API
    UI <-->|"estado ao vivo"| WS
    API --> Brain
    Ingest --> Brain
    Brain --> Adapters
    Adapters --> LLM["Provedores de IA"]
    Brain --> News
    Brain --> DB
    Brain -->|"agent.update"| WS
```

```
shared/   contrato (tipos) usado pelos dois lados + layouts de escritório
server/   API, WebSocket, banco, adaptadores de IA, brain, redação, publicadores
client/   React + Three.js (React Three Fiber): cena, personagens, interface
docs/     API.md (rotas e eventos) e DEPLOY.md (publicação)
```

### Modelos de escritório

| Modelo | Tamanho | Salas |
|---|---|---|
| `tech` (padrão) | 34 x 17 | Desenvolvimento, Laboratório de IA, DevOps & Servidores, Produto & Design, Sala de Reunião, Copa & Cozinha, Recepção e mais |
| `news` | 40 x 27 | Redação, editorias, estúdio, edição, servidores, reuniões, recepção, cafeteria e descanso |

O cenário é o último andar de um prédio com laterais de vidro, numa cidade com trânsito e pedestres.
Em **Ajustes → Visual** dá para mostrar só o escritório.

## Testes

```bash
npm test          # testes do servidor + checagem de tipos do cliente
E2E_BASE=http://localhost:8787 npm --prefix server run e2e   # fluxo completo contra um servidor rodando
```

O teste ponta a ponta cria e apaga agentes de teste: use numa instância de teste, de preferência
com `DEMO_AGENTS=0`. Ele consulta o RSS público do Google Notícias, então precisa de internet.

## Limites conhecidos

- Os personagens são modelos procedurais estilizados; a foto define cores de pele, cabelo e roupa.
- A publicação em site, Facebook e Instagram está implementada, mas sem credenciais só informa quais variáveis faltam.
- Sem `ADMIN_PASSWORD` não há proteção: use só em rede local.

## Roadmap

- [ ] Rostos 3D gerados a partir da foto do agente
- [ ] Adaptadores para mais provedores (Gemini, Mistral)
- [ ] SDK de ingestão em TypeScript e Python
- [ ] Gravação e replay do dia do escritório
- [ ] Mais modelos de planta (loja, estúdio, call center)
- [ ] Tradução da interface para inglês e espanhol

Contribuições são bem-vindas: abra uma issue descrevendo a ideia ou o problema.

## Licença

[MIT](LICENSE) © Kevym Luccas

## Autor

Feito por **Kevym Luccas** (Fantom Tecnologias).

- LinkedIn: [linkedin.com/in/kevymluccas](https://www.linkedin.com/in/kevymluccas)
- Site: [fantomtecnologias.com.br](https://fantomtecnologias.com.br)
