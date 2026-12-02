import { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { verifyToken, AuthPayload } from '../middleware/auth';
import { DomainEvent, domainEventBus } from './domainEventBus';
import { logger } from '../config/logger';

interface AuthenticatedClient {
  ws: WebSocket;
  user: AuthPayload;
}

class WsHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<AuthenticatedClient>();
  private unsubBus: (() => void) | null = null;

  attach(server: HttpServer) {
    if (this.wss) return;
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws, req) => {
      try {
        const url = new URL(req.url || '', 'http://localhost');
        const token = url.searchParams.get('token');
        if (!token) {
          ws.close(4001, 'Missing authentication token');
          return;
        }
        const user = verifyToken(token);
        const client: AuthenticatedClient = { ws, user };
        this.clients.add(client);

        ws.send(
          JSON.stringify({
            type: 'CONNECTED',
            timestamp: new Date().toISOString(),
            payload: { userId: user.userId, role: user.role },
          })
        );

        ws.on('close', () => {
          this.clients.delete(client);
        });
      } catch {
        ws.close(4002, 'Invalid authentication token');
      }
    });

    this.unsubBus = domainEventBus.subscribe('*', (event) => {
      this.broadcastEvent(event);
    });

    logger.info('WebSocket hub attached on /ws');
  }

  broadcastEvent(event: DomainEvent) {
    const serialized = JSON.stringify(event);
    for (const client of this.clients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      // Citizens only receive updates relevant to incidents they created or public notifications
      if (client.user.role === 'CITIZEN') {
        const createdById = (event.payload as { createdById?: string })?.createdById;
        const recipientUserId = (event.payload as { recipientUserId?: string })?.recipientUserId;
        if (createdById !== client.user.userId && recipientUserId !== client.user.userId) {
          continue;
        }
      }

      // Field responders receive assignment/road/incident operational updates
      client.ws.send(serialized);
    }
  }

  close() {
    if (this.unsubBus) {
      this.unsubBus();
      this.unsubBus = null;
    }
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
    this.clients.clear();
  }
}

export const wsHub = new WsHub();
