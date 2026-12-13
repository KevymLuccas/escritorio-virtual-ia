// Arquivo interno: a matéria fica registrada no próprio sistema. Não envia nada para fora.
import type { Publisher } from './base.ts';

export const internalPublisher: Publisher = {
  platform: 'internal',
  status: () => ({ platform: 'internal', configured: true, missing: [] }),
  publish: async () => ({ ok: true, detail: 'Arquivada no acervo interno (não foi enviada a nenhuma plataforma externa).' }),
};
