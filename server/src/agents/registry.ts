// Registro de adaptadores. Para um novo provedor: crie o arquivo em adapters/ e registre aqui.
import type { ProviderKind } from '../../../shared/types.ts';
import type { Adapter, AdapterContext } from './adapters/base.ts';
import { anthropicAdapter } from './adapters/anthropic.ts';
import { openaiAdapter } from './adapters/openai.ts';
import { ollamaAdapter } from './adapters/ollama.ts';
import { webhookAdapter } from './adapters/webhook.ts';
import { externalAdapter } from './adapters/external.ts';
import { demoAdapter } from './adapters/demo.ts';

const factories: Record<ProviderKind, (ctx: AdapterContext) => Adapter> = {
  anthropic: anthropicAdapter,
  openai: openaiAdapter,
  ollama: ollamaAdapter,
  webhook: webhookAdapter,
  external: externalAdapter,
  demo: demoAdapter,
};

export const PROVIDERS = Object.keys(factories) as ProviderKind[];

export function createAdapter(kind: ProviderKind, ctx: AdapterContext): Adapter {
  const f = factories[kind];
  if (!f) throw new Error(`Provedor desconhecido: "${kind}". Use um de: ${PROVIDERS.join(', ')}.`);
  return f(ctx);
}
