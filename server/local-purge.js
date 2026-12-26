import { unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { purgeScope } from './purge.js'

export async function localPurge(req, res, { body, UUID, fail, readStore, changeStore, json }) {
  const folder = purgeScope(await body(req), UUID, fail)
  const store = await readStore()
  const first = store.entries.find(e => !folder || e.folder_id === folder)
  const entries = first ? store.entries.filter(e => e.batch_id === first.batch_id && e.folder_id === first.folder_id) : []
  const items = (store.mediaItems || []).filter(e => !folder || e.folder_id === folder).slice(0, 50)
  const remove = async path => { try { await unlink(path) } catch (err) { if (err.code !== 'ENOENT') throw err } }
  const photo = first?.photo_url?.match(/^\/local-photos\/([0-9a-f-]{36}\.(?:jpeg|png|webp))$/i)
  if (photo && !store.entries.some(e => e.photo_url === first.photo_url && (e.batch_id !== first.batch_id || e.folder_id !== first.folder_id))) {
    await remove(resolve('.local-data', 'photos', photo[1]))
  }
  for (const item of items) {
    if (/^[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|webm|mov)$/i.test(item.object_path)) {
      await remove(resolve('.local-data', 'media', item.object_path))
    }
  }
  let folders = 0
  await changeStore(data => {
    if (first) data.entries = data.entries.filter(e => e.batch_id !== first.batch_id || e.folder_id !== first.folder_id)
    const ids = new Set(items.map(e => e.id))
    data.mediaItems = (data.mediaItems || []).filter(e => !ids.has(e.id))
    if (!first && !items.length) {
      const removed = new Set([...data.folders, ...(data.mediaFolders || [])].filter(f => !folder || f.id === folder).map(f => f.id))
      folders = removed.size
      data.folders = data.folders.filter(f => !removed.has(f.id))
      data.mediaFolders = (data.mediaFolders || []).filter(f => !removed.has(f.id))
    }
  })
  return json(res, 200, { entries: entries.length, memories: items.length, folders, done: !first && !items.length })
}
