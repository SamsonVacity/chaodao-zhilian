import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@plotpilot': fileURLToPath(new URL('./src/plotpilot', import.meta.url)),
    }
  },
  server: {
    host: '0.0.0.0',
    port: 8080,
    allowedHosts: ['www.cdzl.cloud', 'cdzl.cloud', 'localhost', '.cdzl.cloud'],
    proxy: {
      '/admin-api': {
        target: 'http://localhost:3100',
        changeOrigin: true,
        rewrite: (path: string) => path.replace(/^\/admin-api/, '')
      },
      '/api': {
        target: 'http://localhost:9000',
        changeOrigin: true
      },
      '/socket.io': {
        target: 'http://localhost:9000',
        ws: true,
        changeOrigin: true
      },
      '/plotpilot': {
        target: 'http://localhost:18005',
        changeOrigin: true
      }
    }
  }
})
