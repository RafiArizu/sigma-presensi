import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function stableCssModuleReload(): Plugin {
  return {
    name: 'sigma-stable-css-module-reload',
    handleHotUpdate({ file, server }) {
      if (file.endsWith('.module.css')) {
        server.ws.send({ type: 'full-reload', path: '*' });
        return [];
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), stableCssModuleReload()],
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:4000' } },
});
