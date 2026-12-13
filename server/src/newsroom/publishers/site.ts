// Site próprio: envia a matéria por POST JSON para SITE_WEBHOOK_URL.
import { env } from '../../config.ts';
import { apiError, request } from '../../agents/adapters/base.ts';
import type { Publisher } from './base.ts';
import { missingResult, statusFromEnv } from './base.ts';

export const sitePublisher: Publisher = {
  platform: 'site',
  status: () => statusFromEnv('site', ['SITE_WEBHOOK_URL']),
  async publish(story) {
    const st = this.status();
    if (!st.configured) return missingResult(st);
    const token = env('SITE_WEBHOOK_TOKEN');
    try {
      const r = await request(env('SITE_WEBHOOK_URL'), {
        method: 'POST',
        headers: token ? { authorization: `Bearer ${token}` } : {},
        body: {
          id: story.id, title: story.title, body: story.body, caption: story.caption, topic: story.topic,
          imageUrl: story.imageUrl, sourceUrl: story.sourceUrl, sourceName: story.sourceName, publishedAt: new Date().toISOString(),
        },
      }, 30000);
      if (!r.ok) return { ok: false, detail: apiError('O site', r).message };
      return { ok: true, detail: `Enviada ao site (HTTP ${r.status}).` };
    } catch (e: any) { return { ok: false, detail: e.message }; }
  },
};
