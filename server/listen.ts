import type { Server } from 'node:http';
import { serve } from '@hono/node-server';
import type { createApp } from './app.ts';

/**
 * Starts the web server. The library's faster Response class forgets that a live connection
 * was already answered, so this keeps Node's own one.
 */
export const listen = (app: ReturnType<typeof createApp>, port: number, hostname: string): Promise<Server> =>
  new Promise((ready, fail) => {
    const server = serve({ fetch: app.fetch, port, hostname, overrideGlobalObjects: false }, () => ready(server)) as Server;
    server.once('error', fail);
    // A phone on weak internet may need minutes to send a song.
    server.requestTimeout = 15 * 60_000;
    server.headersTimeout = 30_000;
    server.keepAliveTimeout = 75_000;
  });
