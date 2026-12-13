import { errorsRepo } from './db/repos.ts';
import { notify } from './realtime/hub.ts';

export const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Registra erro no banco, no console e avisa quem está com o escritório aberto. */
export function logError(officeId: string, scope: string, error: unknown): void {
  const message = errText(error);
  console.error(`[erro] ${scope}: ${message}`);
  try { errorsRepo.add(officeId, scope, message); } catch (e) { console.error('[erro] falha ao gravar log:', e); }
  notify(officeId, 'error', `${scope}: ${message}`);
}

export const logInfo = (msg: string): void => console.log(`[info] ${msg}`);
