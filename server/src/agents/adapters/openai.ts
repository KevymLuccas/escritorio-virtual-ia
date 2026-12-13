// Compatível com OpenAI, OpenRouter, Groq, LM Studio e qualquer API /chat/completions.
import type { Adapter, AdapterContext } from './base.ts';
import { ConfigError, apiError, healthFail, healthOk, request, trimUrl } from './base.ts';

const DEFAULT_BASE = 'https://api.openai.com/v1';

export function openaiAdapter(ctx: AdapterContext): Adapter {
  const base = trimUrl(ctx.baseUrl) || DEFAULT_BASE;
  const isLocal = /\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(base);
  const headers = (): Record<string, string> => {
    if (!ctx.model) throw new ConfigError('Falta o nome do modelo (ex.: gpt-4o-mini).');
    if (!ctx.secret && !isLocal) throw new ConfigError(`Falta a chave de API para ${new URL(base).host}. Informe a chave no agente ou o nome de uma variável de ambiente (ex.: OPENAI_API_KEY).`);
    return ctx.secret ? { authorization: `Bearer ${ctx.secret}` } : {};
  };
  return {
    async health() {
      try {
        const r = await request(`${base}/models`, { headers: headers() }, 15000);
        if (r.status === 401 || r.status === 403) return healthFail(`Chave de API recusada por ${new URL(base).host} (HTTP ${r.status}).`);
        if (!r.ok) return healthFail(apiError('O provedor', r).message);
        const ids: string[] = Array.isArray(r.data?.data) ? r.data.data.map((m: any) => m.id) : [];
        if (ids.length && !ids.includes(ctx.model)) return healthFail(`Conexão ok, mas o modelo "${ctx.model}" não aparece na lista do provedor.`);
        return healthOk(`Conectado a ${new URL(base).host} (modelo ${ctx.model}).`);
      } catch (e: any) { return healthFail(e.message); }
    },
    async chat(system, messages) {
      const r = await request(`${base}/chat/completions`, {
        method: 'POST', headers: headers(),
        body: { model: ctx.model, max_tokens: 1024, messages: [{ role: 'system', content: system }, ...messages] },
      });
      if (!r.ok) throw apiError('O provedor', r);
      const text = String(r.data?.choices?.[0]?.message?.content ?? '').trim();
      if (!text) throw new Error('O provedor respondeu sem texto.');
      return { text, simulated: false };
    },
  };
}
