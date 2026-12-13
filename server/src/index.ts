// Ponto de entrada: API HTTP + WebSocket + rotinas (cérebro, redação, agendador).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.ts';
import './db/database.ts';
import { conversationsRepo } from './db/repos.ts';
import { authRequired, HttpError } from './auth/auth.ts';
import { attachHub } from './realtime/hub.ts';
import { ensureDefaultOffice } from './offices.ts';
import { loadAgents } from './agents/manager.ts';
import { startBrain } from './agents/brain.ts';
import { demoAgentsEnabled, seedDemoAgents, startDemoWork } from './agents/demo.ts';
import { startPipeline } from './newsroom/pipeline.ts';
import { startScheduler } from './newsroom/scheduler.ts';
import { officesRouter } from './routes/offices.ts';
import { agentsRouter } from './routes/agents.ts';
import { newsroomRouter } from './routes/newsroom.ts';
import { ingestRouter } from './routes/ingest.ts';
import { securityRouter } from './routes/security.ts';
import { logInfo } from './logs.ts';

const app = express();
app.disable('x-powered-by');
// Atrás de proxy reverso: TRUST_PROXY=1 faz o servidor enxergar o IP real do visitante (registro de segurança e freio de login).
if (process.env.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY);
app.use(express.json({ limit: '8mb' }));

app.use('/api', ingestRouter); // antes das rotas com sessão: /api/ingest usa token próprio
app.use('/api', officesRouter);
app.use('/api', agentsRouter);
app.use('/api', newsroomRouter);
app.use('/api', securityRouter);
app.use('/api', (_req, res) => { res.status(404).json({ error: 'Rota não encontrada.' }); });

// Cliente (build do Vite), quando existir
if (fs.existsSync(path.join(config.clientDist, 'index.html'))) {
  app.use(express.static(config.clientDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/ws')) { next(); return; }
    res.sendFile(path.join(config.clientDist, 'index.html'));
  });
}

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) { res.status(err.status).json({ error: err.message }); return; }
  if (err?.type === 'entity.too.large') { res.status(413).json({ error: 'Arquivo grande demais (limite de 8 MB).' }); return; }
  if (err?.type === 'entity.parse.failed') { res.status(400).json({ error: 'JSON inválido no corpo da requisição.' }); return; }
  console.error('[erro] não tratado:', err);
  res.status(500).json({ error: 'Erro interno do servidor. Veja o console do backend.' });
});

// ---------- Inicialização ----------
const firstOffice = ensureDefaultOffice();
// banco novo: equipe fictícia em modo demonstração (sem IA real). DEMO_AGENTS=0 desliga.
if (firstOffice && demoAgentsEnabled()) logInfo(`Modo demonstração: ${seedDemoAgents(firstOffice.id)} agentes fictícios criados em "${firstOffice.brand.companyName}".`);
conversationsRepo.closeAllActive(); // conversas interrompidas por um reinício
loadAgents();

const server = http.createServer(app);
attachHub(server);
server.listen(config.port, '0.0.0.0', () => {
  logInfo(`Servidor em http://localhost:${config.port}`);
  logInfo(authRequired() ? 'Autenticação ativa (ADMIN_PASSWORD definido).' : 'MODO LOCAL: sem ADMIN_PASSWORD, qualquer pessoa com acesso à porta é administradora.');
  startBrain();
  startPipeline();
  startScheduler();
  startDemoWork();
});

process.on('unhandledRejection', (e) => console.error('[erro] rejeição não tratada:', e));
