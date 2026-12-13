// Agente que trabalha em OUTRO sistema e apenas reporta a própria atividade via POST /api/ingest.
// O escritório não o comanda: não há chat nem tarefas enviadas por aqui.
import type { ConnectionHealth } from '../../../../shared/types.ts';
import { config } from '../../config.ts';
import type { Adapter, AdapterContext } from './base.ts';
import { healthFail } from './base.ts';

export const EXTERNAL_CHAT_ERROR = 'Este agente trabalha em outro sistema e só reporta atividade; não aceita mensagens por aqui.';

export const ingestTimeoutMs = (): number => config.ingestTimeoutMin * 60000;

const hhmm = (ts: number): string => {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Saúde derivada apenas do último sinal recebido. Nunca afirma atividade sem evento recente. */
export function externalHealth(lastSignalAt: number, now = Date.now()): ConnectionHealth {
  if (!lastSignalAt) return healthFail('Aguardando o primeiro sinal do agente');
  if (now - lastSignalAt > ingestTimeoutMs()) return healthFail(`Sem sinal desde ${hhmm(lastSignalAt)}`);
  return { ok: true, checkedAt: now, detail: `Reportando atividade (último sinal ${hhmm(lastSignalAt)})` };
}

export function externalAdapter(ctx: AdapterContext): Adapter {
  return {
    async health() { return externalHealth(ctx.lastSignalAt ?? 0); },
    async chat() { throw new Error(EXTERNAL_CHAT_ERROR); },
  };
}
