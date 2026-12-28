import test from 'node:test'
import assert from 'node:assert/strict'
import handler from './api.js'

Object.assign(process.env, {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-test',
  ADMIN_PASSWORD: 'test',
  ADMIN_NAME: 'Admin',
  ADMIN_SECRET_CODE: '1234'
})
const folder = '11111111-1111-4111-8111-111111111111'
async function invoke(resource, method = 'GET', body, cookie = '') {
  const req = {
    method, url: '/api/index?resource=' + resource + '&folder=' + folder,
    headers: { host: 'localhost', origin: 'http://localhost', cookie }, body
  }
  const res = {
    status: 0, headers: {}, headersSent: false,
    setHeader(name, value) { this.headers[name] = value },
    writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers); this.headersSent = true },
    end(text) { this.data = JSON.parse(text) }
  }
  await handler(req, res)
  return res
}
test('public reads, login and protected batch entries', async () => {
  const originalFetch = globalThis.fetch
  const writes = []
  let sid
  globalThis.fetch = async (url, options) => {
    if (url.includes('smmt_sessions')) {
      if (options.method === 'POST') { sid = JSON.parse(options.body).sid; return new Response(null, { status: 201 }) }
      return Response.json(new URL(url).searchParams.get('sid') === 'eq.' + sid ? [{ sid }] : [])
    }
    if (url.includes('smmt_entries') && url.includes('select=*')) return Response.json([{ id: folder, folder_id: folder }])
    if (options.method === 'DELETE') return Response.json([{ id: folder }])
    if (options.method === 'PATCH') return Response.json([{ id: folder, name: 'Updated' }])
    if (options.method === 'POST') {
      writes.push(JSON.parse(options.body))
      return new Response(null, { status: 201 })
    }
    return Response.json([])
  }
  try {
    assert.equal((await invoke('folders')).status, 200)
    assert.equal((await invoke('entries', 'POST', {})).status, 401)
    assert.equal((await invoke('media-delete', 'POST', { id: folder })).status, 401)
    assert.equal((await invoke('purge-data', 'POST', { scope: 'all', confirmation: 'DELETE ALL DATA' })).status, 401)
    assert.equal((await invoke('login', 'POST', { name: 'Admin', code: 'wrong', password: 'test' })).status, 401)
    const login = await invoke('login', 'POST', { username: 'Ravi', name: 'Admin', code: '1234', password: 'test' })
    assert.equal(login.status, 200)
    assert.match(login.headers['Set-Cookie'], /HttpOnly/)
    const session = login.headers['Set-Cookie'].split(';')[0]
    assert.equal((await invoke('entries', 'POST', {}, 'smmt_session=9999999999999.fake')).status, 401)
    const second = await invoke('login', 'POST', { username: 'ravi', name: 'Admin', code: '1234', password: 'test' })
    assert.equal((await invoke('entries', 'POST', {}, session)).status, 401)
    sid = JSON.parse(Buffer.from(session.split('=')[1].split('.')[0], 'base64url')).s
    const payload = {
      folder_id: folder, category: 'collection', date: '2026-01-20',
      items: [{ name: 'A', amount: '100' }, { name: 'B', amount: '250.50' }],
      description: 'Shared'
    }
    assert.equal((await invoke('entries', 'POST', payload, session)).status, 201)
    assert.equal(writes[0].length, 2)
    assert.equal(writes[0][0].batch_id, writes[0][1].batch_id)
    assert.equal(writes[0][1].description, 'Shared')
    assert.equal((await invoke('entries', 'POST', { ...payload, date: '2026-02-31' }, session)).status, 400)
    assert.equal((await invoke('entries', 'POST', { ...payload, items: [{ name: 'A', amount: '-1' }] }, session)).status, 400)
    assert.equal((await invoke('entries', 'POST', { ...payload, category: 'own_expense', description: '' }, session)).status, 400)
    assert.equal((await invoke('entries', 'POST', { ...payload, category: 'own_expense', description: 'Paid personally' }, session)).status, 201)
    assert.equal((await invoke('delete-entry', 'POST', { id: folder })).status, 401)
    assert.equal((await invoke('delete-entry', 'POST', { id: folder }, session)).status, 200)
    assert.equal((await invoke('recent')).status, 200)
    assert.equal((await invoke('update-entry', 'POST', { id: folder, name: 'Updated' })).status, 401)
    assert.equal((await invoke('update-entry', 'POST', { id: folder, name: 'Updated' }, session)).status, 200)
    assert.equal((await invoke('update-entry', 'POST', { id: folder, name: 'Updated', amount: '125.50', date: '2026-01-20', description: 'Reason' }, session)).status, 200)
    assert.equal((await invoke('update-entry', 'POST', { id: folder, name: 'Updated', amount: '-1' }, session)).status, 400)
    assert.equal((await invoke('update-entry', 'POST', { id: folder, name: 'Updated', date: '2026-02-31' }, session)).status, 400)
    assert.equal((await invoke('update-entry', 'POST', { id: folder, name: ' ' }, session)).status, 400)
  } finally { globalThis.fetch = originalFetch }
})
