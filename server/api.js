import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { ownMoveUpdate } from './own-expenses.js'
import { entryEditFields } from './entry-edit.js'
import { mediaRoute } from './media.js'
import { purgeRoute } from './purge.js'

const BUCKET = 'smmt-accounts-photos'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BODY = 3200000
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}
const fail = (status, message) => { throw new HttpError(status, message) }
const equal = (a, b) => {
  const hash = (value) => createHash('sha256').update(String(value)).digest()
  return timingSafeEqual(hash(a), hash(b))
}
const env = () => {
  const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL, ADMIN_NAME, ADMIN_SECRET_CODE } = process.env
  if (![SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ADMIN_EMAIL, ADMIN_NAME, ADMIN_SECRET_CODE].every(Boolean)) {
    fail(503, 'Site setup is incomplete. Please contact the administrator.')
  }
  return { url: SUPABASE_URL.replace(/\/$/, ''), anon: SUPABASE_ANON_KEY, service: SUPABASE_SERVICE_ROLE_KEY, email: ADMIN_EMAIL, name: ADMIN_NAME, code: ADMIN_SECRET_CODE }
}
const json = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}
const cookie = (req) => {
  const part = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith('smmt_session='))
  return part ? decodeURIComponent(part.slice('smmt_session='.length)) : ''
}
const setCookie = (res, token, seconds) => {
  const secure = process.env.VERCEL || process.env.NODE_ENV === 'production' ? '; Secure' : ''
  res.setHeader('Set-Cookie', 'smmt_session=' + encodeURIComponent(token) + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + seconds + secure)
}
const checkOrigin = (req) => {
  try {
    const origin = new URL(req.headers.origin)
    if (origin.host !== req.headers.host) fail(403, 'Invalid request origin.')
  } catch { fail(403, 'Invalid request origin.') }
}
async function body(req) {
  if (Number(req.headers['content-length'] || 0) > MAX_BODY) fail(413, 'Upload is too large.')
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    if (JSON.stringify(req.body).length > MAX_BODY) fail(413, 'Upload is too large.')
    return req.body
  }
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) fail(413, 'Upload is too large.')
    chunks.push(chunk)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') }
  catch { fail(400, 'Invalid JSON.') }
}
async function request(config, path, options = {}, token = config.service) {
  return fetch(config.url + path, {
    ...options,
    headers: { apikey: token === config.service ? config.service : config.anon, Authorization: 'Bearer ' + token, ...options.headers },
    signal: AbortSignal.timeout(20000)
  })
}
async function db(config, path, options = {}) {
  const response = await request(config, '/rest/v1/' + path, {
    ...options, headers: { 'Content-Type': 'application/json', ...options.headers }
  })
  if (!response.ok) fail(502, 'Database request failed. Check the project setup.')
  const text = await response.text()
  return text ? JSON.parse(text) : null
}
async function list(config, table, params) {
  const rows = []
  for (let offset = 0; ; offset += 500) {
    const query = new URLSearchParams({ ...params, limit: '500', offset: String(offset) })
    const page = await db(config, table + '?' + query)
    rows.push(...page)
    if (page.length < 500) return rows
  }
}
async function admin(req, config) {
  const token = cookie(req)
  if (!token) fail(401, 'Please sign in.')
  const response = await request(config, '/auth/v1/user', {}, token)
  if (!response.ok) fail(401, 'Session expired. Please sign in again.')
  const user = await response.json()
  if (String(user.email || '').toLowerCase() !== config.email.toLowerCase()) fail(403, 'Admin access required.')
  return token
}
const cleanName = (value, label) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 100) fail(400, label + ' must be 1–100 characters.')
  return value.trim()
}
const validDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}
function photoData(photo) {
  if (!photo) return null
  const match = typeof photo === 'string' && photo.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/)
  if (!match) fail(400, 'Photo must be JPG, PNG or WEBP.')
  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length > 2 * 1024 * 1024 || !bytes.length) fail(400, 'Photo must be at most 2 MB.')
  const kind = match[1]
  const valid = kind === 'jpeg' ? bytes[0] === 0xff && bytes[1] === 0xd8
    : kind === 'png' ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
    : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
  if (!valid) fail(400, 'Photo format does not match its contents.')
  return { bytes, kind }
}
async function upload(config, photo) {
  if (!photo) return null
  const path = randomUUID() + '.' + (photo.kind === 'jpeg' ? 'jpg' : photo.kind)
  const response = await request(config, '/storage/v1/object/' + BUCKET + '/' + path, {
    method: 'POST', headers: { 'Content-Type': 'image/' + photo.kind }, body: photo.bytes
  })
  if (!response.ok) fail(502, 'Photo upload failed.')
  return { path, url: config.url + '/storage/v1/object/public/' + BUCKET + '/' + path }
}
async function removeUpload(config, path) {
  try {
    await request(config, '/storage/v1/object/' + BUCKET, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [path] })
    })
  } catch {}
}

export default async function handler(req, res) {
  try {
    const resource = new URL(req.url, 'http://localhost').searchParams.get('resource')
    const method = req.method
    if (method !== 'GET' && method !== 'POST') fail(405, 'Method not allowed.')
    if (method === 'POST') checkOrigin(req)
    const config = env()
    if (resource === 'purge-data' && method === 'POST') return await purgeRoute(req, res, config, { admin, body, UUID, fail, db, request, json })
    if (resource?.startsWith('media-')) return await mediaRoute(req, res, resource, config, { db, list, request, body, json, fail, UUID, randomUUID, admin })
    if (resource === 'folders' && method === 'GET') {
      return json(res, 200, { folders: await list(config, 'smmt_folders', { select: 'id,name,created_at', order: 'created_at.desc,id.desc' }) })
    }
    if (resource === 'entries' && method === 'GET') {
      const folder = new URL(req.url, 'http://localhost').searchParams.get('folder')
      if (!UUID.test(folder || '')) fail(400, 'Invalid folder.')
      return json(res, 200, { entries: await list(config, 'smmt_entries', {
        select: 'id,folder_id,category,name,amount,entry_date,description,photo_url,batch_id,created_at',
        folder_id: 'eq.' + folder, order: 'entry_date.desc,created_at.desc,id.desc'
      }) })
    }
    if (resource === 'recent' && method === 'GET') {
      const recent = async (category) => db(config, 'smmt_entries?' + new URLSearchParams({
        select: 'id,folder_id,category,name,amount,entry_date,description,photo_url,batch_id,created_at',
        category: 'eq.' + category, order: 'entry_date.desc,created_at.desc,id.desc', limit: '5'
      }))
      const [collections, expenses] = await Promise.all([recent('collection'), recent('expense')])
      return json(res, 200, { entries: [...collections, ...expenses] })
    }
    if (resource === 'login' && method === 'POST') {
      const input = await body(req)
      if (typeof input.name !== 'string' || typeof input.code !== 'string' || typeof input.password !== 'string' ||
          input.password.length > 1024 || !equal(input.name.trim(), config.name) || !equal(input.code, config.code)) {
        fail(401, 'Invalid login details.')
      }
      const response = await request(config, '/auth/v1/token?grant_type=password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: config.email, password: input.password })
      }, config.anon)
      if (!response.ok) fail(401, 'Invalid login details or sign-in temporarily unavailable.')
      const session = await response.json()
      setCookie(res, session.access_token, Math.max(1, Number(session.expires_in || 3600) - 30))
      return json(res, 200, { ok: true, name: config.name })
    }
    if (resource === 'session' && method === 'GET') {
      try { await admin(req, config); return json(res, 200, { signedIn: true, name: config.name }) }
      catch (err) { if (err.status === 401 || err.status === 403) return json(res, 200, { signedIn: false }); throw err }
    }
    if (resource === 'logout' && method === 'POST') {
      const token = cookie(req)
      if (token) {
        try { await request(config, '/auth/v1/logout?scope=local', { method: 'POST' }, token) } catch {}
      }
      setCookie(res, '', 0)
      return json(res, 200, { ok: true })
    }
    if (resource === 'folders' && method === 'POST') {
      await admin(req, config)
      const input = await body(req)
      const name = cleanName(input.name, 'Folder name')
      const rows = await db(config, 'smmt_folders', {
        method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ name })
      })
      return json(res, 201, { folder: rows[0] })
    }
    if (resource === 'delete-entry' && method === 'POST') {
      await admin(req, config)
      const input = await body(req)
      if (!UUID.test(input.id || '')) fail(400, 'Invalid entry.')
      const response = await request(config, '/rest/v1/smmt_entries?id=eq.' + input.id, {
        method: 'DELETE', headers: { Prefer: 'return=representation' }
      })
      if (!response.ok) fail(502, 'Entry could not be deleted.')
      const rows = await response.json()
      if (!rows.length) fail(404, 'Entry not found.')
      // A photo may be shared by a batch, so retain the stored file.
      return json(res, 200, { ok: true })
    }
    if (resource === 'update-entry' && method === 'POST') {
      await admin(req, config)
      const input = await body(req)
      if (!UUID.test(input.id || '')) fail(400, 'Invalid entry.')
      const fields = entryEditFields(input)
      if ('description' in fields && (!fields.description || fields.description.length > 1200)) {
        const existing = await db(config, 'smmt_entries?id=eq.' + input.id + '&select=category')
        if (!existing.length) fail(404, 'Entry not found.')
        if (existing[0].category === 'own_expense') fail(400, 'Own expenses require a reason of up to 1200 characters.')
      }
      const response = await request(config, '/rest/v1/smmt_entries?id=eq.' + input.id, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify(fields)
      })
      if (!response.ok) fail(502, 'Entry could not be updated.')
      const rows = await response.json()
      if (!rows.length) fail(404, 'Entry not found.')
      return json(res, 200, { ok: true })
    }
    if (resource === 'move-own-expense' && method === 'POST') {
      await admin(req, config)
      const input = await body(req)
      if (!UUID.test(input.id || '')) fail(400, 'Invalid entry.')
      const rows = await db(config, 'smmt_entries?id=eq.' + input.id + '&select=id,name,category,description')
      if (!rows.length) fail(404, 'Entry not found.')
      const update = ownMoveUpdate(rows[0], input)
      const changed = await db(config, 'smmt_entries?id=eq.' + input.id + '&category=eq.own_expense', {
        method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(update)
      })
      if (!changed.length) fail(409, 'This entry has already been moved or deleted. Refresh the page.')
      return json(res, 200, { ok: true })
    }
    if (resource === 'entries' && method === 'POST') {
      await admin(req, config)
      const input = await body(req)
      if (!UUID.test(input.folder_id || '') || !['collection', 'expense', 'own_expense'].includes(input.category)) fail(400, 'Select a folder and category.')
      if (!validDate(input.date)) fail(400, 'Enter a valid date.')
      if (!Array.isArray(input.items) || !input.items.length || input.items.length > 100) fail(400, 'Enter 1–100 names.')
      if (input.description != null && (typeof input.description !== 'string' || input.description.length > 2000)) fail(400, 'Description is too long.')
      if (input.category === 'own_expense' && (!input.description?.trim() || input.description.trim().length > 1200)) fail(400, 'Enter a reason for the personal expense (up to 1200 characters).')
      const batch = randomUUID()
      const rows = input.items.map(item => {
        const amount = String(item.amount ?? '')
        if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) fail(400, 'Enter a positive amount with at most two decimals.')
        return {
          folder_id: input.folder_id, category: input.category, name: cleanName(item.name, 'Name'),
          amount, entry_date: input.date, description: input.description?.trim() || null, batch_id: batch
        }
      })
      const photo = photoData(input.photo)
      const uploaded = await upload(config, photo)
      try {
        if (uploaded) rows.forEach(row => { row.photo_url = uploaded.url })
        await db(config, 'smmt_entries', { method: 'POST', body: JSON.stringify(rows) })
      } catch (err) {
        if (uploaded) await removeUpload(config, uploaded.path)
        throw err
      }
      return json(res, 201, { ok: true, count: rows.length })
    }
    fail(404, 'Not found.')
  } catch (err) {
    if (res.headersSent) return res.end()
    return json(res, err.status || 500, { error: err.status ? err.message : 'Request failed. Please try again.' })
  }
}
