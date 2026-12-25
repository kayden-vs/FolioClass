import { defineConfig, loadEnv } from 'vite'
import { answer, narrate } from './supabase/functions/study/groq.ts'

// Optional loopback-only development bridge for trying Groq before deployment.
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const key = env.GROQ_API_KEY
  const local = Boolean(command === 'serve' && key && !env.VITE_SUPABASE_URL)
  return {
    base: './',
    define: { 'import.meta.env.LOCAL_AI': JSON.stringify(local) },
    plugins: [
      {
        name: 'loopback-demo',
        configureServer(server) {
          if (!local) return
          server.middlewares.use('/local-ai', async (req, res) => {
            if (
              req.method !== 'POST' ||
              !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(req.headers.origin || '') ||
              !['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '')
            ) {
              res.writeHead(403).end()
              return
            }
            try {
              let body = ''
              for await (const chunk of req) {
                body += chunk
                if (body.length > 30000) throw Error('Request too large')
              }
              const data = JSON.parse(body)
              if (data.action === 'speak') {
                const wav = await narrate(key, data.input)
                res.setHeader('Content-Type', 'audio/wav')
                res.end(Buffer.from(await wav.arrayBuffer()))
              } else {
                const result = await answer(key, data.question, data.passages)
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify(result))
              }
            } catch (e) {
              res.writeHead(502).end(e instanceof Error ? e.message : 'Groq failed')
            }
          })
        },
      },
    ],
  }
})
