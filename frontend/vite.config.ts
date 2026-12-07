import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In docker-compose the API is reachable as http://api:4000; locally it's localhost.
const target = process.env.API_PROXY_TARGET ?? 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': { target, changeOrigin: true },
      '/socket.io': { target, ws: true, changeOrigin: true },
    },
  },
});
