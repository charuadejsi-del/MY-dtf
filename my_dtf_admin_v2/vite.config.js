import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
export default defineConfig({
  plugins: [svelte({ compilerOptions: { compatibility: { componentApi: 4 } } })],
  build: { target: 'es2020', cssCodeSplit: false, assetsInlineLimit: 0, chunkSizeWarningLimit: 600 },
});
