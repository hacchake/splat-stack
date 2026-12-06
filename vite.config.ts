import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages のサブパス（/splat-stack/）でもアセットや Web Worker を相対パスで解決する
  base: './',
  worker: {
    format: 'es',
  },
});
