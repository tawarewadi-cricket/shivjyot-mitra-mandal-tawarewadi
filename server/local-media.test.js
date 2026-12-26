import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'

test('local gallery uploads photos and videos separately from accounts', async () => {
  const original = process.cwd(), temp = await mkdtemp(join(tmpdir(), 'smmt-test-'))
  process.chdir(temp)
  const { localMediaRoute, serveLocalMedia } = await import('./local-media.js')
  let store = { folders: [], entries: [] }
  const fail = (status, message) => { throw Object.assign(new Error(message), { status }) }
  const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)) }
  const body = async req => { const chunks = []; for await (const chunk of req) chunks.push(chunk); return JSON.parse(Buffer.concat(chunks)) }
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost')
      if (url.pathname.startsWith('/local-media/')) return await serveLocalMedia(url.pathname, res)
      await localMediaRoute(req, res, url.searchParams.get('resource'), {
        readStore: async () => store, changeStore: async fn => fn(store), body, json, fail,
        signedIn: request => request.headers['x-test-admin'] === 'yes',
        UUID: /^[0-9a-f]{8}-[0-9a-f-]{27}$/i
      })
    } catch (err) { json(res, err.status || 500, { error: err.message }) }
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const base = 'http://127.0.0.1:' + server.address().port
    const post = async (resource, data) => {
      const response = await fetch(base + '/?resource=' + resource, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
      assert.ok(response.ok, await response.clone().text()); return response.json()
    }
    const { folder } = await post('media-folders', { name: 'Memories' })
    for (const mime of ['image/jpeg', 'video/mp4']) {
      const file = Buffer.from('test media')
      const prepared = await post('media-prepare', { folder_id: folder.id, mime, size: file.length })
      const response = await fetch(base + prepared.uploadUrl, { method: 'POST', headers: { 'Content-Type': mime }, body: file })
      assert.equal(response.status, 200)
      await post('media-complete', { id: prepared.id })
    }
    const { items } = await (await fetch(base + '/?resource=media-items&folder=' + folder.id)).json()
    assert.deepEqual(items.map(x => x.kind).sort(), ['image', 'video'])
    assert.equal((await fetch(base + items[0].url)).status, 200)
    assert.equal(store.entries.length, 0)
    const deletion = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: items[0].id }) }
    assert.equal((await fetch(base + '/?resource=media-delete', deletion)).status, 401)
    deletion.headers['x-test-admin'] = 'yes'
    assert.equal((await fetch(base + '/?resource=media-delete', deletion)).status, 200)
    assert.equal((await fetch(base + items[0].url)).status, 404)
    assert.equal(store.mediaItems.length, 1)
  } finally {
    await new Promise(resolve => server.close(resolve))
    process.chdir(original)
    await rm(temp, { recursive: true, force: true })
  }
})
