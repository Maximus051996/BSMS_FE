import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // In dev we proxy /api and /data to the BE so the FE can use plain
  // relative URLs and avoid CORS during local development.
  const proxyTarget =
    env.VITE_API_BASE_URL?.trim() || 'http://localhost:3001';

  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
        },
        '/data': {
          target: proxyTarget,
          changeOrigin: true,
        },
      },
    },
  };
});
