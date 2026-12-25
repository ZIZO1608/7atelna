import type { ServerResponse } from 'node:http';

export type Role = 'guest' | 'dj' | 'screen';

export type Client = {
  role: Role;
  guestId: number | null;
  send: (message: string) => void;
  close: () => void;
};

const BEAT_MS = 20_000;
/** Keeps proxies from closing a quiet line, and lets the page notice when a line has died without a word. */
const BEAT = 'event: beat\ndata: 1\n\n';
/** A phone that has fallen this far behind is dropped. It reconnects and gets a fresh list. */
const MAX_BACKLOG = 512 * 1024;

/** Keeps every open page of a party connected with Server-Sent Events. */
export class Hub {
  readonly #rooms = new Map<number, Set<Client>>();
  readonly #beat: NodeJS.Timeout;

  constructor() {
    this.#beat = setInterval(() => {
      for (const room of this.#rooms.values()) for (const client of room) client.send(BEAT);
    }, BEAT_MS);
    this.#beat.unref();
  }

  join(partyId: number, role: Role, guestId: number | null, response: ServerResponse, headers: Record<string, string | string[]>): Client {
    response.writeHead(200, {
      ...headers,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive',
    });
    // Spread reconnects out so a restart is not met by every phone at the same moment.
    response.write(`retry: ${2000 + Math.floor(Math.random() * 3000)}\n\n`);

    const room = this.#rooms.get(partyId) ?? new Set<Client>();
    this.#rooms.set(partyId, room);
    const client: Client = {
      role,
      guestId,
      send: (message) => {
        // After close() a sleeping phone can still be taking in the last words. Adding more would stop the whole server.
        if (response.destroyed || response.writableEnded) return;
        if (response.writableLength > MAX_BACKLOG) response.destroy();
        else response.write(message);
      },
      close: () => response.end(),
    };
    room.add(client);
    response.on('close', () => {
      room.delete(client);
      if (room.size === 0) this.#rooms.delete(partyId);
    });
    return client;
  }

  room(partyId: number): ReadonlySet<Client> {
    return this.#rooms.get(partyId) ?? new Set();
  }

  /** Different phones with the page open. Two tabs of one guest count once. */
  online(partyId: number): number {
    const guests = new Set<number | null>();
    for (const client of this.room(partyId)) if (client.role === 'guest') guests.add(client.guestId);
    return guests.size;
  }

  /** Big screens that are open right now. */
  screens(partyId: number): Client[] {
    return [...this.room(partyId)].filter((client) => client.role === 'screen');
  }

  closeAll(): void {
    clearInterval(this.#beat);
    for (const room of this.#rooms.values()) for (const client of room) client.close();
  }
}

export const frame = (message: unknown): string => `data: ${JSON.stringify(message)}\n\n`;
