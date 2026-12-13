import type { Adapter, AdapterContext } from './base.ts';
import { ConfigError, apiError, healthFail, healthOk, request, trimUrl } from './base.ts';

const DEFAULT_BASE = 'http://localhost:11434';

export function ollamaAdapter(ctx: AdapterContext): Adapter {
  const base = trimUrl(ctx.baseUrl) || DEFAULT_BASE;
  const needModel = (): void => {
    if (!ctx.model) throw new ConfigError('Falta o nome do modelo do Ollama (ex.: llama3.1). Baixe com "ollama pull <modelo>".');
  };
  return {
    async health() {
      try {
        needModel();
        const r = await request(`${base}/api/tags`, {}, 8000);
        if (!r.ok) return healthFail(apiError('Ollama', r).message);
        const names: string[] = (r.data?.models || []).map((m: any) => String(m.name));
        const found = names.some((n) => n === ctx.model || n.split(':')[0] === ctx.model);
        if (!found) return healthFail(`Ollama está rodando em ${base}, mas o modelo "${ctx.model}" não está instalado. Rode: ollama pull ${ctx.model}`);
        return healthOk(`Conectado ao Ollama em ${base} (modelo ${ctx.model}).`);
      } catch (e: any) {
        if (e instanceof ConfigError) return healthFail(e.message);
        return healthFail(`${e.message} O Ollama está instalado e em execução em ${base}?`);
      }
    },
    async chat(system, messages) {
      needModel();
      const r = await request(`${base}/api/chat`, {
        method: 'POST',
        body: { model: ctx.model, stream: false, messages: [{ role: 'system', content: system }, ...messages] },
      }, 180000);
      if (!r.ok) throw apiError('Ollama', r);
      const text = String(r.data?.message?.content ?? '').trim();
      if (!text) throw new Error('O Ollama respondeu sem texto.');
      return { text, simulated: false };
    },
  };
}
