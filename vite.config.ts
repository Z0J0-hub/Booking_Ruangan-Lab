import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react()],
  server: {
    watch: { ignored: ['**/.tools/**', '**/.runtime/**', '**/reports/**'] },
    proxy: {
      '^/api/(admin/monitoring|health)$': { target: 'http://127.0.0.1:3002' },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
