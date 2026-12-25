import { defineConfig, type Plugin } from 'vite';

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

export default defineConfig({
  root: 'web',
  plugins: [partyRoutes()],
  esbuild: { jsx: 'automatic', jsxImportSource: 'preact' },
  server: { proxy: { '/api': 'http://localhost:3000' } },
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
