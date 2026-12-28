import type { Response } from 'express';
import type { Role } from '../../src/shared/types';

interface SseClient {
  id: string;
  userId: string;
  role: Role;
  res: Response;
}

class RealtimeBroadcaster {
  private readonly clients = new Map<string, SseClient>();

  addClient(client: SseClient): void {
    this.clients.set(client.id, client);
  }

  removeClient(id: string): void {
    this.clients.delete(id);
  }

  emitToAll(event: string, payload: unknown): void {
    const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of this.clients.values()) {
      try {
        client.res.write(data);
      } catch {
        this.clients.delete(client.id);
      }
    }
  }

  emitToRole(role: Role, event: string, payload: unknown): void {
    const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of this.clients.values()) {
      if (client.role === role) {
        try {
          client.res.write(data);
        } catch {
          this.clients.delete(client.id);
        }
      }
    }
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of this.clients.values()) {
      if (client.userId === userId) {
        try {
          client.res.write(data);
        } catch {
          this.clients.delete(client.id);
        }
      }
    }
  }

  activeCount(): number {
    return this.clients.size;
  }
}

export const realtimeHub = new RealtimeBroadcaster();
