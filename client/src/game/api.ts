import type { ServerEvent } from '../../../shared/types.ts';

const TOKEN_KEY = 'vao_token';

/** Token de admin (login) ou de visitante (?view=...). */
export function getToken(): string {
  const view = new URLSearchParams(location.search).get('view');
  if (view) return view;
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
export function setToken(t: string) {
  try { localStorage.setItem(TOKEN_KEY, t); } catch { /* armazenamento indisponível */ }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError('Servidor inacessível. Verifique se o backend está rodando.', 0);
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* resposta não-JSON */ }
  if (!res.ok) throw new ApiError(data?.error || `Erro ${res.status}`, res.status);
  return data as T;
}

/** WebSocket com reconexão automática. Retorna função para encerrar. */
export function connectRealtime(officeId: string, onEvent: (e: ServerEvent) => void, onState: (online: boolean) => void): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let retry = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    if (closed) return;
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws?office=${encodeURIComponent(officeId)}&token=${encodeURIComponent(getToken())}`);
    ws.onopen = () => { retry = 0; onState(true); };
    ws.onmessage = (m) => {
      try { onEvent(JSON.parse(m.data as string)); } catch { /* evento inválido ignorado */ }
    };
    ws.onclose = () => {
      onState(false);
      if (closed) return;
      retry = Math.min(retry + 1, 6);
      timer = setTimeout(open, 500 * 2 ** retry);
    };
    ws.onerror = () => ws?.close();
  };
  open();
  return () => { closed = true; clearTimeout(timer); ws?.close(); };
}
