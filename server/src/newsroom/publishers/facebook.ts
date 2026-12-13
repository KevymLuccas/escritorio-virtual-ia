// Página do Facebook via Graph API. Requer FB_PAGE_ID e FB_PAGE_TOKEN (token de página com pages_manage_posts).
import { env } from '../../config.ts';
import { apiError, request } from '../../agents/adapters/base.ts';
import type { Publisher } from './base.ts';
import { missingResult, statusFromEnv } from './base.ts';

export const GRAPH = 'https://graph.facebook.com/v21.0';

export const facebookPublisher: Publisher = {
  platform: 'facebook',
  status: () => statusFromEnv('facebook', ['FB_PAGE_ID', 'FB_PAGE_TOKEN']),
  async publish(story) {
    const st = this.status();
    if (!st.configured) return missingResult(st);
    const page = encodeURIComponent(env('FB_PAGE_ID'));
    const access_token = env('FB_PAGE_TOKEN');
    const message = story.caption || `${story.title}\n\n${story.body}`.slice(0, 5000);
    try {
      const r = story.imageUrl
        ? await request(`${GRAPH}/${page}/photos`, { method: 'POST', body: { url: story.imageUrl, caption: message, access_token } }, 60000)
        : await request(`${GRAPH}/${page}/feed`, { method: 'POST', body: { message, ...(story.sourceUrl ? { link: story.sourceUrl } : {}), access_token } }, 60000);
      if (!r.ok || !r.data?.id) return { ok: false, detail: apiError('O Facebook', r).message };
      return { ok: true, detail: `Publicada na página do Facebook (id ${r.data.post_id || r.data.id}).` };
    } catch (e: any) { return { ok: false, detail: e.message }; }
  },
};
