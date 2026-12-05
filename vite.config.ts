import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: 'localhost',
    port: 5173,
    proxy: {
      // Phase 3: proxy LangBridge calls to the Python translation server.
      // Eliminates browser CORS errors when the Python server is on a LAN IP.
      // translationClient.ts calls /api/langbridge/* in the browser.
      '/api/langbridge': {
        target: process.env.TRANSLATION_API_URL ?? 'http://192.168.2.12:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/langbridge/, ''),
      },
    },
  },
  optimizeDeps: {
    exclude: ['@mastra/core', '@mastra/mcp'],
  },
})
