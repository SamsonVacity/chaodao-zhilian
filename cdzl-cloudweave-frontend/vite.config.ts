import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  base: '/cloudweave/',
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  server: {
    host: '0.0.0.0',
    port: 8081,
    proxy: {
      '/cloudweave-api': {
        target: 'http://localhost:3200',
        changeOrigin: true,
        rewrite: (p: string) => p.replace(/^\/cloudweave-api/, '')
      },
      '/admin-api': {
        target: 'http://localhost:3100',
        changeOrigin: true,
        rewrite: (p: string) => p.replace(/^\/admin-api/, '')
      }
    }
  }
})