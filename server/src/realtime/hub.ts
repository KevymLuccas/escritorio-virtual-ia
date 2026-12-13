// Canal de eventos em tempo real (WebSocket) por escritório.
import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import type { ServerEvent, Notification } from '../../../shared/types.ts';
import { resolveToken } from '../auth/auth.ts';
import { officesRepo } from '../db/repos.ts';
import { uid } from '../db/database.ts';

const rooms = new Map<string, Set<WebSocket>>();

export function attachHub(server: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname !== '/ws') { socket.destroy(); return; }
    const officeId = url.searchParams.get('office') || '';
    const auth = resolveToken(url.searchParams.get('token') || '');
    const allowed = auth && officesRepo.get(officeId) && (auth.role === 'admin' || auth.officeId === officeId);
    if (!auth || !allowed) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      let set = rooms.get(officeId);
      if (!set) { set = new Set(); rooms.set(officeId, set); }
      set.add(ws);
      (ws as any).isAlive = true;
      (ws as any).role = auth.role;
      ws.on('pong', () => { (ws as any).isAlive = true; });
      ws.on('close', () => set!.delete(ws));
      ws.on('error', () => set!.delete(ws));
      ws.send(JSON.stringify({ type: 'hello', officeId, role: auth.role } satisfies ServerEvent));
    });
  });

  // derruba conexões mortas
  setInterval(() => {
    for (const set of rooms.values()) for (const ws of set) {
      if (!(ws as any).isAlive) { ws.terminate(); set.delete(ws); continue; }
      (ws as any).isAlive = false;
      try { ws.ping(); } catch { /* ignorado */ }
    }
  }, 30000).unref();
}

/** Fecha as conexões de visitantes de um escritório (usado ao revogar links). */
export function dropViewers(officeId: string): number {
  let n = 0;
  for (const ws of rooms.get(officeId) ?? []) if ((ws as any).role === 'viewer') { ws.close(4001, 'link revogado'); n++; }
  return n;
}

export function broadcast(officeId: string, event: ServerEvent): void {
  const set = rooms.get(officeId);
  if (!set || set.size === 0) return;
  const data = JSON.stringify(event);
  for (const ws of set) if (ws.readyState === 1) ws.send(data);
}

export function notify(officeId: string, kind: Notification['kind'], text: string): void {
  broadcast(officeId, { type: 'notification', notification: { id: uid(), kind, text, ts: Date.now() } });
}
