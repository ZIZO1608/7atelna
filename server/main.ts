import { stayAwake } from './awake.ts';
import { config } from './config.ts';
import { log } from './log.ts';
import { randomKey } from './secrets.ts';
import { explainStart, start } from './start.ts';

const adminPassword = config.adminPassword || randomKey(9);
if (!config.adminPassword) {
  console.log(`\n  No ADMIN_PASSWORD set. For this run only, the password for /admin is: ${adminPassword}\n`);
}

const { stop, port } = await start(config, adminPassword).catch((error: unknown) => explainStart(error, config));
log.info('listening', { port });
console.log(`  Open http://localhost:${port}/admin to create a party.`);
stayAwake();

const leave = (signal: string): void => {
  log.info('stopping', { signal });
  setTimeout(() => process.exit(0), 5000).unref();
  void stop().then(() => process.exit(0));
};
process.on('SIGTERM', () => leave('SIGTERM'));
process.on('SIGINT', () => leave('SIGINT'));
