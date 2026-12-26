import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { createApp } from './app.ts';
import { prepareDirs, type Config } from './config.ts';
import { openDb } from './db.ts';
import { Hub } from './hub.ts';
import { listen } from './listen.ts';
import { log } from './log.ts';
import { Catalog } from './music/catalog.ts';
import { Pages } from './pages.ts';
import { Parties } from './party.ts';
import { Phones } from './phones.ts';
import { Signer } from './secrets.ts';

const SWEEP_MS = 30_000;

/** True when it is Hattelna itself that already answers on this port, and not some other program. */
const alreadyRuns = (port: number): Promise<boolean> =>
  fetch(`http://127.0.0.1:${port}/api/where`, { signal: AbortSignal.timeout(2000) })
    .then((answer) => answer.json())
    .then((where: unknown) => where !== null && typeof where === 'object' && 'base' in where && 'local' in where)
    .catch(() => false);

/** Turns the usual reasons a server will not start into a sentence, instead of a page of code. */
export const explainStart = async (error: unknown, config: Config): Promise<never> => {
  const { code = '', syscall = '' }: NodeJS.ErrnoException = error instanceof Error ? error : new Error();
  if (code === 'EADDRINUSE' && (await alreadyRuns(config.port))) {
    // A second one on another port would share the list with nobody: guests on one, the DJ on the other.
    console.error(`\n  Hattelna is already running. Open http://localhost:${config.port}/admin, or close the window it runs in and start again.\n`);
  } else if (code === 'EADDRINUSE') {
    console.error(`\n  Another program uses port ${config.port}. Close it, or put PORT=3001 in a file named .env here.\n`);
  } else if (code === 'EACCES' && syscall === 'listen') {
    console.error(`\n  This computer does not allow port ${config.port}. Put another one, such as PORT=3001, in a file named .env here.\n`);
  } else if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
    console.error(`\n  Cannot write to ${config.dataDir}. In Docker, mount a volume there that user 1000 may write to.\n`);
  } else {
    log.error('start-failed', error);
  }
  process.exit(1);
};

/** Puts all the pieces together and opens the door. */
export const start = async (config: Config, adminPassword: string, hostname = '0.0.0.0') => {
  prepareDirs(config);
  // A server that was already running under the app's first name keeps its parties.
  const [file, old] = ['7atelna.db', 'sam3na.db'].map((name) => join(config.dataDir, name)) as [string, string];
  const db = openDb(!existsSync(file) && existsSync(old) ? old : file);
  const hub = new Hub();
  const phones = new Phones(db, config);
  const catalog = new Catalog(config);
  const parties = new Parties(db, hub, catalog, config, phones);
  const app = createApp({
    config,
    adminPassword,
    parties,
    phones,
    hub,
    catalog,
    signer: new Signer(config.dataDir),
    pages: new Pages(join(import.meta.dirname, '../dist')),
    healthy: () => Boolean(db.prepare('SELECT 1 AS ok').get()),
  });
  const server = await listen(app, config.port, hostname);

  const sweep = () => void parties.sweep().catch((error) => log.error('sweep-failed', error));
  sweep();
  const sweeper = setInterval(sweep, SWEEP_MS);

  return {
    db,
    parties,
    port: (server.address() as AddressInfo).port,
    stop: async () => {
      clearInterval(sweeper);
      hub.closeAll();
      const closed = new Promise((done) => server.close(done));
      // Browsers keep a spare connection open that would hold this up, and the phones could not come back meanwhile.
      setTimeout(() => server.closeAllConnections(), 500).unref();
      await closed;
      parties.close();
      db.close();
    },
  };
};
