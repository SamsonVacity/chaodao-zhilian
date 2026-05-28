import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    host: '0.0.0.0',
    port: 8000,
    allowedHosts: ['www.cdzl.cloud', 'cdzl.cloud', 'localhost', '.cdzl.cloud'],
    proxy: {
      '/api': {
        target: 'http://localhost:9000',
        changeOrigin: true
      },
      '/admin-api': {
        target: 'http://localhost:3100',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/admin-api/, '/api/v1')
      },
      '/socket.io': {
        target: 'http://localhost:9000',
        ws: true,
        changeOrigin: true
      }
    }
  }
})
