import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base ensures seamless deployment to GitHub Pages subpaths (/repo-name/) and local preview.
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          peerjs: ['peerjs'],
        },
      },
    },
  },
  server: {
    port: 5173,
    open: false,
  },
});
