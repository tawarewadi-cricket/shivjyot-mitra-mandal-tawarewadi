import { readList } from './read-list.js'
// Used only by server/local.js when LOCAL_DEMO=1. The Vercel API never imports this module.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { resolve } from 'node:path'
import { ownMoveUpdate } from './own-expenses.js'
import { entryEditFields } from './entry-edit.js'
import { localMediaRoute } from './local-media.js'
import { localPurge } from './local-purge.js'

const dir = resolve('.local-data')
const photos = resolve(dir, 'photos')
const dataFile = resolve(dir, 'accounts.json')
const sessions = new Map()
let store
let queue = Promise.resolve()
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const hash = (s) => createHash('sha256').update(String(s)).digest()
const equal = (a, b) => timingSafeEqual(hash(a), hash(b))
const fail = (status, message) => { throw Object.assign(new Error(message), { status }) }
const json = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}
async function readStore() {
  if (!store) {
    try { store = JSON.parse(await readFile(dataFile, 'utf8')) }
    catch (err) {
      if (err.code !== 'ENOENT') throw err
      store = { folders: [], entries: [] }
    }
  }
  return store
}
function changeStore(fn) {
  const task = queue.then(async () => {
    const next = structuredClone(await readStore())
    const result = fn(next)
    await mkdir(dir, { recursive: true })
    await writeFile(dataFile + '.tmp', JSON.stringify(next, null, 2))
    await rename(dataFile + '.tmp', dataFile)
    store = next
    return result
  })
  queue = task.catch(() => {})
  return task
}
async function body(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 3200000) fail(413, 'Upload is too large.')
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') }
  catch { fail(400, 'Invalid JSON.') }
}
function cookie(req) {
  return (req.headers.cookie || '').split(';').map(x => x.trim())
    .find(x => x.startsWith('smmt_session='))?.slice('smmt_session='.length) || ''
}
function signedIn(req) {
  const token = cookie(req)
  const expires = sessions.get(token)
  if (!expires || expires < Date.now()) {
    sessions.delete(token)
    return false
  }
  return true
}
function sessionCookie(res, token, age) {
  res.setHeader('Set-Cookie', 'smmt_session=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + age)
}
function name(value, label) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) fail(400, label + ' must be 1–100 characters.')
  return value.trim()
}
function dateValid(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}
async function photoUrl(value) {
  if (!value) return null
  const match = typeof value === 'string' && value.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/)
  if (!match) fail(400, 'Choose a JPG, PNG or WEBP photo.')
  const bytes = Buffer.from(match[2], 'base64')
  if (!bytes.length || bytes.length > 2 * 1024 * 1024) fail(400, 'Photo must be at most 2 MB.')
  const ext = match[1]
  const valid = ext === 'jpeg' ? bytes[0] === 0xff && bytes[1] === 0xd8
    : ext === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  if (!valid) fail(400, 'Photo format does not match its contents.')
  const file = randomUUID() + '.' + ext
  await mkdir(photos, { recursive: true })
  await writeFile(resolve(photos, file), bytes)
  return '/local-photos/' + file
}
export async function serveDemoPhoto(path, res) {
  const file = path.slice('/local-photos/'.length)
  if (!/^[0-9a-f-]{36}\.(jpeg|png|webp)$/i.test(file)) {
    res.writeHead(404); return res.end('Not found')
  }
  try {
    const bytes = await readFile(resolve(photos, file))
    res.writeHead(200, { 'Content-Type': 'image/' + file.split('.').pop() })
    res.end(bytes)
  } catch { res.writeHead(404); res.end('Not found') }
}
export async function demoHandler(req, res) {
  try {
    const { ADMIN_NAME, ADMIN_SECRET_CODE, ADMIN_PASSWORD } = process.env
    if (!ADMIN_NAME || !ADMIN_SECRET_CODE || !ADMIN_PASSWORD) fail(503, 'Set local admin values in .env first.')
    if (req.method !== 'GET' && req.method !== 'POST') fail(405, 'Method not allowed.')
    if (req.method === 'POST') {
      try {
        if (new URL(req.headers.origin).host !== req.headers.host) fail(403, 'Invalid request origin.')
      } catch { fail(403, 'Invalid request origin.') }
    }
    const url = new URL(req.url, 'http://localhost')
    const resource = url.searchParams.get('resource')
    if (resource === 'read-list' && req.method === 'POST') {
      if (!signedIn(req)) fail(401, 'Please sign in.')
      return json(res, 200, await readList(await body(req)))
    }
    if (resource?.startsWith('media-')) return await localMediaRoute(req, res, resource, { readStore, changeStore, body, json, fail, UUID, signedIn })
    if (resource === 'session' && req.method === 'GET') {
      return json(res, 200, { signedIn: signedIn(req), name: signedIn(req) ? ADMIN_NAME : undefined })
    }
    if (resource === 'login' && req.method === 'POST') {
      const input = await body(req)
      if (!equal(input.name?.trim() || '', ADMIN_NAME) || !equal(input.code || '', ADMIN_SECRET_CODE) ||
          !equal(input.password || '', ADMIN_PASSWORD)) fail(401, 'Invalid login details.')
      const token = randomBytes(32).toString('hex')
      sessions.set(token, Date.now() + 8 * 60 * 60 * 1000)
      sessionCookie(res, token, 8 * 60 * 60)
      return json(res, 200, { ok: true, name: ADMIN_NAME })
    }
    if (resource === 'logout' && req.method === 'POST') {
      sessions.delete(cookie(req))
      sessionCookie(res, '', 0)
      return json(res, 200, { ok: true })
    }
    if (resource === 'folders' && req.method === 'GET') return json(res, 200, { folders: (await readStore()).folders })
    if (resource === 'entries' && req.method === 'GET') {
      const folder = url.searchParams.get('folder')
      if (!UUID.test(folder || '')) fail(400, 'Invalid folder.')
      return json(res, 200, { entries: (await readStore()).entries.filter(e => e.folder_id === folder)
        .sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.created_at.localeCompare(a.created_at)) })
    }
    if (resource === 'recent' && req.method === 'GET') {
      const entries = (await readStore()).entries
      const latest = (category) => entries.filter(e => e.category === category)
        .sort((a, b) => b.entry_date.localeCompare(a.entry_date) || b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
        .slice(0, 5)
      return json(res, 200, { entries: [...latest('collection'), ...latest('expense')] })
    }
    if (!signedIn(req)) fail(401, 'Please sign in.')
    if (resource === 'purge-data' && req.method === 'POST') return await localPurge(req, res, { body, UUID, fail, readStore, changeStore, json })
    if (resource === 'folders' && req.method === 'POST') {
      const input = await body(req)
      const folder = { id: randomUUID(), name: name(input.name, 'Folder name'), created_at: new Date().toISOString() }
      await changeStore(data => { data.folders.unshift(folder) })
      return json(res, 201, { folder })
    }
    if (resource === 'delete-entry' && req.method === 'POST') {
      const input = await body(req)
      if (!UUID.test(input.id || '')) fail(400, 'Invalid entry.')
      await changeStore(data => {
        const index = data.entries.findIndex(e => e.id === input.id)
        if (index < 0) fail(404, 'Entry not found.')
        data.entries.splice(index, 1)
      })
      return json(res, 200, { ok: true })
    }
    if (resource === 'update-entry' && req.method === 'POST') {
      const input = await body(req)
      if (!UUID.test(input.id || '')) fail(400, 'Invalid entry.')
      const fields = entryEditFields(input)
      await changeStore(data => {
        const entry = data.entries.find(e => e.id === input.id)
        if (!entry) fail(404, 'Entry not found.')
        const description = 'description' in fields ? fields.description : entry.description
        if (entry.category === 'own_expense' && (!description || description.length > 1200)) fail(400, 'Own expenses require a reason of up to 1200 characters.')
        Object.assign(entry, fields)
      })
      return json(res, 200, { ok: true })
    }
    if (resource === 'move-own-expense' && req.method === 'POST') {
      const input = await body(req)
      if (!UUID.test(input.id || '')) fail(400, 'Invalid entry.')
      await changeStore(data => {
        const entry = data.entries.find(e => e.id === input.id)
        if (!entry) fail(404, 'Entry not found.')
        Object.assign(entry, ownMoveUpdate(entry, input))
      })
      return json(res, 200, { ok: true })
    }
    if (resource === 'entries' && req.method === 'POST') {
      const input = await body(req)
      if (!UUID.test(input.folder_id || '') || !['collection', 'expense', 'own_expense'].includes(input.category)) fail(400, 'Select a folder and category.')
      if (!dateValid(input.date)) fail(400, 'Enter a valid date.')
      if (!Array.isArray(input.items) || !input.items.length || input.items.length > 100) fail(400, 'Enter 1–100 names.')
      if (input.description != null && (typeof input.description !== 'string' || input.description.length > 2000)) fail(400, 'Description is too long.')
      if (input.category === 'own_expense' && (!input.description?.trim() || input.description.trim().length > 1200)) fail(400, 'Enter a reason for the personal expense (up to 1200 characters).')
      const batch = randomUUID()
      const rows = input.items.map(item => {
        const amount = String(item.amount ?? '')
        if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) fail(400, 'Enter a positive amount with at most two decimals.')
        return {
          id: randomUUID(), folder_id: input.folder_id, category: input.category,
          name: name(item.name, 'Name'), amount, entry_date: input.date,
          description: input.description?.trim() || null, batch_id: batch, created_at: new Date().toISOString()
        }
      })
      if (!(await readStore()).folders.some(f => f.id === input.folder_id)) fail(400, 'Folder not found.')
      const photo = await photoUrl(input.photo)
      rows.forEach(row => { row.photo_url = photo })
      await changeStore(data => { data.entries.unshift(...rows) })
      return json(res, 201, { ok: true, count: rows.length })
    }
    fail(404, 'Not found.')
  } catch (err) {
    if (res.headersSent) return res.end()
    return json(res, err.status || 500, { error: err.status ? err.message : 'Local request failed.' })
  }
}
