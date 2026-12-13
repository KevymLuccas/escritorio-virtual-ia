// Conecta agentes que já existem em outro sistema (n8n, API própria etc.) via HTTP.
// Envia:  POST baseUrl  { agent:{name,role}, system, messages, message, healthCheck? }
// Aceita: { reply } | { text } | { output } | { message } | string pura
import type { Adapter, AdapterContext, ChatMsg } from './base.ts';
import { ConfigError, apiError, healthFail, healthOk, request } from './base.ts';

export function extractReply(data: unknown): string {
  if (typeof data === 'string') return data.trim();
  if (Array.isArray(data)) return data.length ? extractReply(data[0]) : '';
  if (data && typeof data === 'object') {
    const d = data as Record<string, unknown>;
    for (const k of ['reply', 'text', 'output', 'message']) {
      const v = d[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (v && typeof v === 'object') { const inner = extractReply(v); if (inner) return inner; }
    }
  }
  return '';
}

export function webhookAdapter(ctx: AdapterContext): Adapter {
  const url = ctx.baseUrl.trim();
  const check = (): void => {
    if (!url) throw new ConfigError('Falta a URL do webhook do agente (endpoint que recebe a mensagem e devolve a resposta).');
    try { new URL(url); } catch { throw new ConfigError(`A URL do webhook é inválida: "${url}".`); }
  };
  const headers = (): Record<string, string> => (ctx.secret ? { authorization: `Bearer ${ctx.secret}` } : {});
  const body = (system: string, messages: ChatMsg[], extra: object = {}) => ({
    agent: { name: ctx.agentName, role: ctx.agentRole }, system, messages,
    message: messages[messages.length - 1]?.content ?? '', ...extra,
  });
  return {
    async health() {
      try {
        check();
        const r = await request(url, {
          method: 'POST', headers: headers(),
          body: body('Teste de conexão. Responda apenas "ok".', [{ role: 'user', content: 'ping' }], { healthCheck: true }),
        }, 30000);
        if (r.status === 401 || r.status === 403) return healthFail(`O webhook recusou a autenticação (HTTP ${r.status}). Verifique o token.`);
        if (!r.ok) return healthFail(apiError('O webhook', r).message);
        if (!extractReply(r.data)) return healthFail('O webhook respondeu, mas sem texto. Ele deve devolver {"reply": "..."} (ou text/output/message).');
        return healthOk(`Webhook respondeu em ${new URL(url).host}.`);
      } catch (e: any) { return healthFail(e.message); }
    },
    async chat(system, messages) {
      check();
      const r = await request(url, { method: 'POST', headers: headers(), body: body(system, messages) }, 120000);
      if (!r.ok) throw apiError('O webhook', r);
      const text = extractReply(r.data);
      if (!text) throw new Error('O webhook respondeu sem texto. Ele deve devolver {"reply": "..."} (ou text/output/message).');
      return { text, simulated: false };
    },
  };
}
