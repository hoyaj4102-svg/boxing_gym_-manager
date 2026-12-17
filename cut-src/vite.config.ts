import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Built output is committed to ../cut/ because RM's Vercel build runs no npm
// install (installCommand is empty). Rebuild with: npm ci && npm run build
export default defineConfig({
  base: '/cut/',
  plugins: [react()],
  build: { outDir: '../cut', emptyOutDir: true, sourcemap: false },
  preview: { port: 4173 },
});
