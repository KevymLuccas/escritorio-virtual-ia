// Registro de plataformas. Para uma nova: crie o publisher e adicione aqui.
import type { Platform, PlatformStatus } from '../../../../shared/types.ts';
import type { Publisher } from './base.ts';
import { internalPublisher } from './internal.ts';
import { sitePublisher } from './site.ts';
import { facebookPublisher } from './facebook.ts';
import { instagramPublisher } from './instagram.ts';

export const publishers: Record<Platform, Publisher> = {
  internal: internalPublisher,
  site: sitePublisher,
  facebook: facebookPublisher,
  instagram: instagramPublisher,
};

export const PLATFORMS = Object.keys(publishers) as Platform[];
export const platformStatuses = (): PlatformStatus[] => PLATFORMS.map((p) => publishers[p].status());
