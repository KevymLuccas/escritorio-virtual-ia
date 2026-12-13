// Instagram (conta profissional) via Graph API. Requer IG_USER_ID e IG_ACCESS_TOKEN.
// O Instagram só aceita publicação com imagem em URL pública.
import { env } from '../../config.ts';
import { apiError, request } from '../../agents/adapters/base.ts';
import type { Publisher } from './base.ts';
import { missingResult, statusFromEnv } from './base.ts';
import { GRAPH } from './facebook.ts';

export const instagramPublisher: Publisher = {
  platform: 'instagram',
  status: () => statusFromEnv('instagram', ['IG_USER_ID', 'IG_ACCESS_TOKEN']),
  async publish(story) {
    const st = this.status();
    if (!st.configured) return missingResult(st);
    if (!story.imageUrl) return { ok: false, detail: 'O Instagram exige uma imagem em URL pública e esta matéria não tem imagem.' };
    const user = encodeURIComponent(env('IG_USER_ID'));
    const access_token = env('IG_ACCESS_TOKEN');
    const caption = (story.caption || story.title).slice(0, 2200);
    try {
      const media = await request(`${GRAPH}/${user}/media`, { method: 'POST', body: { image_url: story.imageUrl, caption, access_token } }, 60000);
      if (!media.ok || !media.data?.id) return { ok: false, detail: apiError('O Instagram (criação da mídia)', media).message };
      const pub = await request(`${GRAPH}/${user}/media_publish`, { method: 'POST', body: { creation_id: media.data.id, access_token } }, 60000);
      if (!pub.ok || !pub.data?.id) return { ok: false, detail: apiError('O Instagram (publicação)', pub).message };
      return { ok: true, detail: `Publicada no Instagram (id ${pub.data.id}).` };
    } catch (e: any) { return { ok: false, detail: e.message }; }
  },
};
