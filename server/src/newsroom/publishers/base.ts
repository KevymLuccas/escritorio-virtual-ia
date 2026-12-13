import type { Platform, PlatformStatus, Story } from '../../../../shared/types.ts';
import { env } from '../../config.ts';

export interface PublishResult { ok: boolean; detail: string }

export interface Publisher {
  platform: Platform;
  status(): PlatformStatus;
  /** Publicação real. Nunca retorna ok sem confirmação da plataforma. */
  publish(story: Story): Promise<PublishResult>;
}

export function statusFromEnv(platform: Platform, required: string[]): PlatformStatus {
  const missing = required.filter((name) => !env(name));
  return { platform, configured: missing.length === 0, missing };
}

export const missingResult = (s: PlatformStatus): PublishResult =>
  ({ ok: false, detail: `Plataforma não configurada. Falta no .env do servidor: ${s.missing.join(', ')}.` });
