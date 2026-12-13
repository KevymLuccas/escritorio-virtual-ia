// Interface comum a todos os provedores de IA. Cada agente usa um adaptador próprio.
import type { ConnectionHealth } from '../../../../shared/types.ts';

export interface ChatMsg { role: 'user' | 'assistant'; content: string }

export interface AdapterContext {
  agentName: string;
  agentRole: string;
  model: string;
  baseUrl: string;
  secret: string | null; // já resolvido (banco cifrado ou variável de ambiente)
  lastSignalAt?: number; // só para 'external': horário do último evento de ingestão
}

/** Dica opcional sobre o tipo de pedido. Só o adaptador demo usa (para roteirizar respostas). */
export interface ChatHint { kind: string; title?: string }

export interface ChatResult { text: string; simulated: boolean }

export interface Adapter {
  /** Teste real de conexão. Nunca retorna ok sem ter verificado. */
  health(): Promise<ConnectionHealth>;
  chat(system: string, messages: ChatMsg[], hint?: ChatHint): Promise<ChatResult>;
}

/** Erro de configuração: falta algo que o usuário precisa fornecer. */
export class ConfigError extends Error {}

export const healthOk = (detail: string): ConnectionHealth => ({ ok: true, checkedAt: Date.now(), detail });
export const healthFail = (detail: string): ConnectionHealth => ({ ok: false, checkedAt: Date.now(), detail });

export const trimUrl = (u: string): string => u.trim().replace(/\/+$/, '');

/** fetch com timeout e mensagens de erro legíveis. Retorna o corpo já interpretado. */
export async function request(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: unknown } = {},
  timeoutMs = 60000,
): Promise<{ status: number; ok: boolean; data: any; raw: string }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method || 'GET',
      headers: { ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(init.headers || {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e: any) {
    const host = (() => { try { return new URL(url).host; } catch { return url; } })();
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new Error(`Tempo esgotado (${Math.round(timeoutMs / 1000)}s) aguardando ${host}.`);
    const cause = e?.cause?.code || e?.cause?.message || e?.message || 'erro de rede';
    throw new Error(`Não foi possível conectar a ${host} (${cause}).`);
  }
  const raw = await res.text();
  let data: any = raw;
  try { data = JSON.parse(raw); } catch { /* resposta não-JSON */ }
  return { status: res.status, ok: res.ok, data, raw };
}

/** Extrai a mensagem de erro de respostas de API em formatos comuns. */
export function apiError(prefix: string, r: { status: number; data: any; raw: string }): Error {
  const d = r.data;
  const msg = (typeof d === 'object' && d && (d.error?.message || (typeof d.error === 'string' ? d.error : '') || d.message)) || String(r.raw).slice(0, 200);
  return new Error(`${prefix} respondeu HTTP ${r.status}: ${msg || 'sem detalhes'}`);
}
