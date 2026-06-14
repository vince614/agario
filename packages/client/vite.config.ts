import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    port: 5173,
  },
  // Le package @agario/shared est consomme en source TS directe ; Vite le
  // transpile et le bundle sans etape de build intermediaire.
});
