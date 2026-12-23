import { defineConfig, normalizePath } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

const privateDirectories = ['.tools', '.runtime', 'reports'].map(directory =>
  normalizePath(fileURLToPath(new URL(directory, import.meta.url))) + '/**');

export default defineConfig({
  plugins: [react()],
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', ...privateDirectories] },
    watch: { ignored: privateDirectories },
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
