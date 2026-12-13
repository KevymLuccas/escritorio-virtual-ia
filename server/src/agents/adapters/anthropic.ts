import type { Adapter, AdapterContext } from './base.ts';
import { ConfigError, apiError, healthFail, healthOk, request } from './base.ts';

const API = 'https://api.anthropic.com/v1';
export const ANTHROPIC_DEFAULT_MODEL = 'claude-sonnet-5-5';

export function anthropicAdapter(ctx: AdapterContext): Adapter {
  const model = ctx.model || ANTHROPIC_DEFAULT_MODEL;
  const headers = (): Record<string, string> => {
    if (!ctx.secret) throw new ConfigError('Falta a chave de API da Anthropic. Informe a chave no agente ou o nome de uma variável de ambiente (ex.: ANTHROPIC_API_KEY).');
    return { 'x-api-key': ctx.secret, 'anthropic-version': '2023-06-01' };
  };
  return {
    async health() {
      try {
        const r = await request(`${API}/models/${encodeURIComponent(model)}`, { headers: headers() }, 15000);
        if (r.ok) return healthOk(`Conectado à Anthropic (modelo ${model}).`);
        if (r.status === 401) return healthFail('A Anthropic recusou a chave de API (HTTP 401). Verifique a chave.');
        if (r.status === 404) return healthFail(`Chave aceita, mas o modelo "${model}" não existe ou não está disponível para esta conta.`);
        return healthFail(apiError('Anthropic', r).message);
      } catch (e: any) { return healthFail(e.message); }
    },
    async chat(system, messages) {
      const r = await request(`${API}/messages`, {
        method: 'POST', headers: headers(),
        body: { model, max_tokens: 1024, system, messages },
      });
      if (!r.ok) throw apiError('Anthropic', r);
      const text = (r.data?.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
      if (!text) throw new Error('A Anthropic respondeu sem texto.');
      return { text, simulated: false };
    },
  };
}
