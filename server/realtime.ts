import type http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { DatabaseSync } from 'node:sqlite';
import { loadUserById, parseCookieHeader, SESSION_COOKIE_NAME, verifySessionToken } from './auth.js';

export interface RealtimeHub {
  pushToUser: (userId: string, event: { type: string; payload: unknown }) => void;
  pushToUsers: (userIds: string[], event: { type: string; payload: unknown }) => void;
  close: () => void;
}

export function setupRealtimeHub(server: http.Server, db: DatabaseSync): RealtimeHub {
  const wss = new WebSocketServer({ server, path: '/ws' });
  const connections = new Map<string, Set<WebSocket>>();

  wss.on('connection', (ws, req) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const session = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
    if (!session) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const user = loadUserById(db, session.uid);
    if (!user || user.is_suspended) {
      ws.close(4003, 'Forbidden');
      return;
    }

    let userSockets = connections.get(user.id);
    if (!userSockets) {
      userSockets = new Set();
      connections.set(user.id, userSockets);
    }
    userSockets.add(ws);

    ws.send(JSON.stringify({ type: 'connected', payload: { userId: user.id } }));

    ws.on('close', () => {
      const set = connections.get(user.id);
      if (set) {
        set.delete(ws);
        if (set.size === 0) connections.delete(user.id);
      }
    });
  });

  const pushToUser = (userId: string, event: { type: string; payload: unknown }) => {
    const set = connections.get(userId);
    if (!set) return;
    const raw = JSON.stringify(event);
    for (const sock of set) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(raw);
      }
    }
  };

  const pushToUsers = (userIds: string[], event: { type: string; payload: unknown }) => {
    const raw = JSON.stringify(event);
    for (const uid of userIds) {
      const set = connections.get(uid);
      if (!set) continue;
      for (const sock of set) {
        if (sock.readyState === WebSocket.OPEN) {
          sock.send(raw);
        }
      }
    }
  };

  return {
    pushToUser,
    pushToUsers,
    close: () => wss.close(),
  };
}
