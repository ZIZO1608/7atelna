// Runs before everything else, so an old Node says what is wrong instead of "Unknown file extension .ts".
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.error(`
  Hattelna needs Node.js 22.18 or newer. This computer has ${process.versions.node}.
  Install the LTS version from https://nodejs.org, then run this again.
`);
  process.exit(1);
}

const here = (path) => existsSync(new URL(`../${path}`, import.meta.url));
if (!here('node_modules/hono')) {
  console.error('\n  Run "npm install" first, then this again.\n');
  process.exit(1);
}
// A fresh copy has no pages yet, and guests would only find an empty site.
if (!here('dist/index.html')) {
  console.log('\n  First start: building the pages. This takes a few seconds.\n');
  try {
    execSync('npm run build', { stdio: 'inherit' });
  } catch {
    console.error('\n  The pages could not be built. Run "npm install" (without --omit=dev), then this again.\n');
    process.exit(1);
  }
}
