import fs from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const realRoot = fs.realpathSync(process.cwd());
if (process.cwd() !== realRoot) {
  // Align Node cwd with realpath on Windows cross-drive junctions so Vite dev transforms,
  // esbuild optimizeDeps, and Rollup production builds share one canonical root path.
  process.chdir(realRoot);
}

export default defineConfig({
  root: realRoot,
  base: process.env.VITE_BASE_PATH || '/snap/',
  plugins: [react(), tailwindcss()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@huggingface/transformers'],
  },
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks: {
          fabric: ['fabric'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
});
