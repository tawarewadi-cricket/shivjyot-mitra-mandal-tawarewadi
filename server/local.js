import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import handler from './api.js'
import { demoHandler, serveDemoPhoto } from './local-demo.js'
import { serveLocalMedia } from './local-media.js'

try {
  const env = await readFile('.env', 'utf8')
  for (const line of env.split(/\r?\n/)) {
    const match = line.match(/^\uFEFF?\s*([A-Z_]+)\s*=(.*)$/)
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2')
    }
  }
} catch {}

const files = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'],
  ['/app.js', 'app.js'], ['/ocr.js', 'ocr.js'], ['/ledger-rows.js', 'ledger-rows.js'], ['/bilingual.js', 'bilingual.js'], ['/extras.js', 'extras.js'], ['/style.css', 'style.css']
])
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }
const demo = process.env.LOCAL_DEMO === '1'
console.log('GEMINI_API_KEY: ' + (process.env.GEMINI_API_KEY ? 'found' : 'NOT FOUND in ' + resolve('.env')))
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (path === '/api/index') return (demo ? demoHandler : handler)(req, res)
  if (demo && path.startsWith('/local-photos/')) return serveDemoPhoto(path, res)
  if (demo && path.startsWith('/local-media/')) return serveLocalMedia(path, res, req)
  const file = files.get(path)
  if (!file) { res.writeHead(404); return res.end('Not found') }
  try {
    const body = await readFile(resolve('public', file))
    res.writeHead(200, { 'Content-Type': types[extname(file)] })
    res.end(body)
  } catch { res.writeHead(500); res.end('Unable to load page') }
}).listen(Number(process.env.PORT || 3000), '127.0.0.1', () => {
  console.log('Open http://localhost:' + (process.env.PORT || 3000))
  if (demo) console.log('Local demo mode: data stays in .local-data; Supabase is not used.')
})
