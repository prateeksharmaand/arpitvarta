import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/admin',
  build: {
    outDir: 'dist',
  },
  server: {
    proxy: {
      // Override for local testing: VITE_API_PROXY=https://api.example.com npm run dev
      '/api': process.env.VITE_API_PROXY || 'http://localhost:3000',
    },
  },
});
