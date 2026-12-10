import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react-swc'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, __dirname, '')
  const host = env.HOST ?? 'localhost'

  return {
    root: __dirname,
    cacheDir: '../../node_modules/.vite/apps/envited-x-web',
    resolve: {
      conditions: ['@envited-x-data-space/source'],
    },
    server: {
      port: 4202,
      host,
      proxy: {
        '/api': {
          target: env.API_URL ?? `http://${host}:8788`,
          changeOrigin: true,
          rewrite: path => path.replace(/^\/api/, ''),
        },
      },
    },
    preview: {
      port: 4301,
      host,
    },
    plugins: [tanstackRouter({ target: 'react', autoCodeSplitting: true }), react(), tailwindcss()],
    build: {
      outDir: './dist',
      emptyOutDir: true,
      reportCompressedSize: true,
    },
  }
})
