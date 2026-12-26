import { realpathSync } from 'node:fs';
import { build, defineConfig, type Plugin } from 'vite';

// VS Code opens folders as c:\ and Windows itself says C:\. Vite takes the two for different files and packs Preact twice,
// which leaves the pages blank.
process.chdir(realpathSync.native('.'));

/** In development, sends /dj/CODE and friends to the page that handles them, as the real server does. */
const partyRoutes = (): Plugin => ({
  name: 'party-routes',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const page = req.url?.match(/^\/(dj|screen|admin)(?:\/[^.]*)?(?:\?.*)?$/)?.[1];
      if (page) req.url = `/${page}.html`;
      next();
    });
  },
});

/** The notifications' script runs outside every page, so it is one file of its own with a name that never changes. */
const serviceWorker = (): Plugin => ({
  name: 'service-worker',
  apply: 'build',
  closeBundle: async () => {
    await build({
      configFile: false,
      root: 'web',
      publicDir: false,
      logLevel: 'warn',
      build: { outDir: '../dist', emptyOutDir: false, target: 'safari16', lib: { entry: 'src/sw.ts', name: 'sw', formats: ['iife'], fileName: () => 'sw.js' } },
    });
  },
});

export default defineConfig({
  root: 'web',
  plugins: [partyRoutes(), serviceWorker()],
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  server: { proxy: { '/api': 'http://localhost:3000', '/logos': 'http://localhost:3000' } },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    target: ['es2021', 'safari15', 'chrome100'],
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: { index: 'web/index.html', dj: 'web/dj.html', screen: 'web/screen.html', admin: 'web/admin.html' },
    },
  },
});
