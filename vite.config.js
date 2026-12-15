import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  // the API server's port comes from .env (PORT=…), so both halves always agree
  const env = loadEnv(mode, process.cwd(), '');
  const api = `http://localhost:${env.PORT || 3001}`;
  return {
    base: process.env.VITE_BASE_PATH || '/react-vite-deploy',
    plugins: [react()],
    server: {
      proxy: {
        '/api': api,
        '/media': api,
      },
    },
  };
});
