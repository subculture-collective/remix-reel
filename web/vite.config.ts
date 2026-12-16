import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The running Compose stack serves the engine API and the synced film facts.
const stack = process.env.REMIX_REEL_STACK || 'http://127.0.0.1:5190';
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: { '/api': stack, '/data': stack } },
});
