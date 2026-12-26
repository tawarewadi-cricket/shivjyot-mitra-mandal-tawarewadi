import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import handler from './api.js'

try {
  const env = await readFile('.env', 'utf8')
  for (const line of env.split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(.*)$/)
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2')
    }
  }
} catch {}

const files = new Map([
  ['/', 'index.html'], ['/index.html', 'index.html'],
  ['/app.js', 'app.js'], ['/style.css', 'style.css']
])
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }
createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (path === '/api/index') return handler(req, res)
  const file = files.get(path)
  if (!file) { res.writeHead(404); return res.end('Not found') }
  try {
    const body = await readFile(resolve('public', file))
    res.writeHead(200, { 'Content-Type': types[extname(file)] })
    res.end(body)
  } catch { res.writeHead(500); res.end('Unable to load page') }
}).listen(Number(process.env.PORT || 3000), () => {
  console.log('Open http://localhost:' + (process.env.PORT || 3000))
})
