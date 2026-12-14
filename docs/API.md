# Contrato da API (servidor ⇄ escritório 3D)

Tipos em `shared/types.ts`. Servidor em `http://localhost:8787`. Todas as rotas sob `/api`.
Autenticação: header `Authorization: Bearer <token>`. Sem `ADMIN_PASSWORD` no `.env`, o
servidor roda em **modo local** (todos são admin, `authRequired=false`). Erros: status HTTP
+ `{ "error": "mensagem legível em português" }`.

## Sessão
| Método | Rota | Papel | Corpo → Resposta |
|---|---|---|---|
| GET | `/api/session` | qualquer | → `Session` |
| POST | `/api/auth/login` | público | `{password}` → `{token}` |
| POST | `/api/offices/:id/share` | admin | → `{token}` (link somente-leitura: `/?view=<token>`) |

## Escritórios
| GET | `/api/offices` | qualquer | → `Office[]` (viewer: só o dele) |
| POST | `/api/offices` | admin | `{companyName, template?}` → `Office`. `template`: `"tech"` (padrão, 9 salas) ou `"news"` (12 salas) |
| POST | `/api/offices/:id/template` | admin | `{template}` → `Office`. Substitui salas e móveis pelo modelo; agentes de salas que deixaram de existir vão para a sala principal |
| GET | `/api/offices/:id` | qualquer | → `Office` |
| PATCH | `/api/offices/:id` | admin | `{brand?, settings?}` → `Office` |
| PUT | `/api/offices/:id/layout` | admin | `{layout, cost}` → `Office` (debita `cost`; 400 se faltar dinheiro) |
| DELETE | `/api/offices/:id` | admin | → `{ok}` |
| GET | `/api/offices/:id/security` | admin | → `SecurityReport` (senha ativa, origem da chave de cifragem, links de visitante, sessões, token de integração, eventos de acesso e erros) |
| DELETE | `/api/offices/:id/share` | admin | Revoga todos os links de visitante do escritório e derruba quem assiste por eles → `{revoked, dropped}` |
| DELETE | `/api/auth/sessions` | admin | Encerra todas as sessões de administrador → `{revoked}` |

`POST /api/auth/login` responde 429 depois de 10 senhas erradas em 10 minutos da mesma origem. Atrás de proxy, defina `TRUST_PROXY=1` para a origem ser o IP real.
`settings` aceita também `freeRoam` (agentes ociosos circulam; padrão ligado) e `cityName` (letreiro da cidade).

## Agentes
| GET | `/api/offices/:id/agents` | qualquer | → `Agent[]` |
| POST | `/api/offices/:id/agents` | admin | `AgentInput` → `Agent` (debita HIRE_COST; respeita maxAgentsForLevel) |
| PATCH | `/api/agents/:id` | admin | `Partial<AgentInput>` → `Agent` |
| DELETE | `/api/agents/:id` | admin | → `{ok}` |
| POST | `/api/agents/:id/test` | admin | → `ConnectionHealth` (teste real da conexão) |
| GET | `/api/agents/:id/detail` | qualquer | → `{memories: Memory[], activities: Activity[], conversations: Conversation[]}` |
| POST | `/api/agents/:id/chat` | admin | `{text}` → `{conversationId, reply: ChatMessage}` |
| DELETE | `/api/agents/:id/memories` | admin | → `{ok}` |

## Conversas
| GET | `/api/offices/:id/conversations` | qualquer | → `Conversation[]` (sem mensagens, mais recentes primeiro) |
| GET | `/api/conversations/:id` | qualquer | → `Conversation` (com `messages`) |
| POST | `/api/offices/:id/meetings` | admin | `{topic, agentIds}` → `Conversation` (reunião real na sala de reuniões) |

## Redação
| GET | `/api/offices/:id/stories` | qualquer | → `Story[]` |
| POST | `/api/offices/:id/stories` | admin | `{topic?}` → `Story` (inicia pauta; sem topic o pesquisador escolhe nos feeds) |
| POST | `/api/stories/:id/approve` | admin | `{platforms, scheduledAt?}` → `Story` |
| POST | `/api/stories/:id/reject` | admin | → `Story` |
| PATCH | `/api/stories/:id` | admin | `{title?, body?, caption?}` → `Story` |
| GET | `/api/offices/:id/platforms` | qualquer | → `PlatformStatus[]` |
| GET | `/api/offices/:id/report` | qualquer | → `Report` |

## Tempo real
WebSocket em `/ws?office=<id>&token=<token>`. O servidor envia `ServerEvent` (JSON).
Primeiro evento: `hello`. O cliente não envia nada além de pings.

## Divisão de responsabilidades
O servidor é a autoridade sobre **o que** cada agente está fazendo (`status`, `taskLabel`,
`progress`, `location`). O cliente decide **como** mostrar: calcula o caminho até a mesa ou
sala indicada e anima o personagem. A mesa de cada agente é atribuída no cliente
(mesas da sala `department`, por ordem de `createdAt`).

## Ingestão: agentes externos reportam a própria atividade
Para agentes que já trabalham em outro sistema (provider `external`). O escritório não os
comanda: apenas mostra o que eles informam.

| Método | Rota | Auth | Corpo → Resposta |
|---|---|---|---|
| GET | `/api/offices/:id/ingest-token` | admin | → `{token}` (cria se não existir) |
| POST | `/api/offices/:id/ingest-token` | admin | → `{token}` (gera um novo e invalida o anterior) |
| POST | `/api/ingest` | `Authorization: Bearer <ingest token>` | `IngestEvent` ou `{events: IngestEvent[]}` → `{ok, agents: [{name, id}]}` |

```ts
interface IngestEvent {
  agent: string;          // nome do agente (chave; sem diferenciar maiúsculas). Criado automaticamente se não existir.
  role?: string;          // cargo (usado na criação ou para atualizar)
  at?: string;            // onde o agente está: copa, café, água, banheiro, recepção, reunião, elevador, nome de sala, ou "mesa"
  department?: string;    // id, nome ou tipo de sala (ex.: "dev", "Laboratório de IA"); aceita apelidos como tech, ia, devops, produto, suporte
  status?: AgentStatus;   // working | researching | writing | reviewing | publishing | talking | meeting | resting | idle | problem | offline
  task?: string;          // texto curto do que está fazendo agora
  progress?: number;      // 0..1
  say?: string;           // fala do agente (aparece em balão e no log)
  to?: string;            // nome de outro agente com quem fala (opcional)
  memory?: string;        // fato a registrar na memória do agente
}
```
Regras: `meeting` leva o agente à sala de reuniões; `resting` à cafeteria/descanso; os demais
status, à mesa. Agente `external` sem nenhum evento há 10 minutos passa a `offline`
("sem sinal desde HH:MM"; ajustável com `INGEST_TIMEOUT_MIN`). O brain e a redação interna não
atribuem tarefas a agentes `external`.

## Modo demonstração
Com o banco vazio, o servidor cria o escritório padrão e, se `DEMO_AGENTS` não estiver desligado
(`0`), uma equipe fictícia com provider `demo`. Com `DEMO_ACTIVITY` ligado (padrão), esses agentes
pegam tarefas roteirizadas (provider `demo`, que a interface sinaliza com um selo único de modo demonstração), que chegam pelo WebSocket como qualquer
`agent.update`. Publicação em servidor: veja `DEPLOY.md`.
