import test from 'node:test'
import assert from 'node:assert/strict'
import { purgeScope, purgeRoute } from './purge.js'
import { localPurge } from './local-purge.js'

const folder = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
const uuid = /^[0-9a-f-]{36}$/
const fail = (status, message) => { throw Object.assign(new Error(message), { status }) }
test('purge requires the correct scope confirmation', () => {
  assert.equal(purgeScope({ scope: 'all', confirmation: 'DELETE ALL DATA' }, uuid, fail), '')
  assert.equal(purgeScope({ scope: 'folder', folder_id: folder, confirmation: 'DELETE FOLDER DATA' }, uuid, fail), folder)
  assert.throws(() => purgeScope({ scope: 'all', confirmation: 'yes' }, uuid, fail))
  assert.throws(() => purgeScope({ scope: 'folder', folder_id: '', confirmation: 'DELETE FOLDER DATA' }, uuid, fail))
})
test('folder purge only removes matching entries and memories', async () => {
  let entries = [{ folder_id: folder, batch_id: 'a' }, { folder_id: other, batch_id: 'b' }]
  let items = [{ id: 'm1', folder_id: folder, object_path: 'one' }, { id: 'm2', folder_id: other, object_path: 'two' }]
  const accountFolders = [{ id: folder }, { id: other }], galleryFolders = [{ id: folder }]
  let result, files = []
  const db = async (_, path, options = {}) => {
    if (path.startsWith('smmt_folders?') || path.startsWith('smmt_media_folders?')) {
      const folders = path.startsWith('smmt_folders?') ? accountFolders : galleryFolders
      if (options.method === 'DELETE') { const index = folders.findIndex(f => f.id === folder); if (index >= 0) folders.splice(index, 1); return null }
      return folders.filter(f => f.id === folder)
    }
    if (path.startsWith('smmt_entries?') && options.method === 'DELETE') {
      const removed = entries.filter(e => e.batch_id === 'a' && e.folder_id === folder)
      entries = entries.filter(e => !removed.includes(e)); return removed
    }
    if (path.startsWith('smmt_entries?')) return entries.filter(e => e.folder_id === folder).slice(0, 1)
    if (path.startsWith('smmt_media_items?') && options.method === 'DELETE') {
      const removed = items.filter(e => e.folder_id === folder); items = items.filter(e => !removed.includes(e)); return removed
    }
    return items.filter(e => e.folder_id === folder)
  }
  const deps = { admin: async () => {}, body: async () => ({ scope: 'folder', folder_id: folder, confirmation: 'DELETE FOLDER DATA' }),
    UUID: uuid, fail, db, request: async (_, path, options) => { files.push(JSON.parse(options.body)); return { ok: true } },
    json: (_, status, data) => { result = data } }
  await purgeRoute({}, {}, { url: 'https://example.test' }, deps)
  assert.deepEqual(result, { entries: 1, memories: 1, folders: 0, done: false })
  assert.equal(entries[0].folder_id, other)
  assert.equal(items[0].folder_id, other)
  assert.deepEqual(files[0].prefixes, ['one'])
  await purgeRoute({}, {}, { url: 'https://example.test' }, deps)
  assert.equal(result.done, true)
  assert.equal(result.folders, 1)
  assert.deepEqual(accountFolders, [{ id: other }])
  assert.deepEqual(galleryFolders, [])
})
test('local folder purge removes the folder after its contents', async () => {
  const store = { folders: [{ id: folder }, { id: other }], mediaFolders: [{ id: folder }],
    entries: [{ folder_id: folder, batch_id: 'a' }], mediaItems: [] }
  let result
  const deps = { body: async () => ({ scope: 'folder', folder_id: folder, confirmation: 'DELETE FOLDER DATA' }),
    UUID: uuid, fail, readStore: async () => store, changeStore: async fn => fn(store),
    json: (_, status, data) => { result = data } }
  await localPurge({}, {}, deps)
  assert.equal(result.done, false)
  await localPurge({}, {}, deps)
  assert.equal(result.folders, 1)
  assert.deepEqual(store.folders, [{ id: other }])
  assert.deepEqual(store.mediaFolders, [])
})
