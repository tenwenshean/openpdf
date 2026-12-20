import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => mode === 'single' ? {
  // `npm run build:single` -> one offline HTML file you can double-click (dist-single/index.html)
  plugins: [react(), viteSingleFile()],
  build: { target: 'es2020', outDir: 'dist-single', assetsInlineLimit: 1e9, chunkSizeWarningLimit: 5000 },
} : {
  plugins: [react()],
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: { manualChunks: { pdfjs: ['pdfjs-dist'], pdflib: ['pdf-lib'], react: ['react', 'react-dom'] } },
    },
  },
})