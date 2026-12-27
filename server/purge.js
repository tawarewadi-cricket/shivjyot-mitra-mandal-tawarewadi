import { MEDIA_BUCKET } from './media.js'

export function purgeScope(input, UUID, fail) {
  if (input.scope === 'all' && input.confirmation === 'DELETE ALL DATA') return ''
  if (input.scope === 'folder' && UUID.test(input.folder_id || '') && input.confirmation === 'DELETE FOLDER DATA') return input.folder_id
  fail(400, 'Enter the requested confirmation and select a valid scope.')
}

// Process one account batch and up to 50 memories per request.
export async function purgeRoute(req, res, config, deps) {
  const { admin, body, UUID, fail, db, request, json, guard } = deps
  await admin(req, config)
  const input = await body(req)
  const folder = purgeScope(input, UUID, fail)
  if (folder) await guard?.(req, config, folder)
  else if ((await db(config, 'smmt_folder_codes?select=folder_id&limit=1'))?.length) fail(403, 'Some folders have a code. Delete them one at a time.')
  const filter = folder ? '&folder_id=eq.' + folder : ''
  const first = await db(config, 'smmt_entries?select=batch_id,folder_id,photo_url&limit=1' + filter)
  const items = await db(config, 'smmt_media_items?select=id,object_path&limit=50' + filter)
  let entries = 0, memories = 0
  const removeFiles = async (bucket, paths) => {
    if (!paths.length) return
    const result = await request(config, '/storage/v1/object/' + bucket, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [...new Set(paths)] })
    })
    if (!result.ok) fail(502, 'File removal failed. Some data may already have been deleted. Retry to continue.')
  }
  if (first.length) {
    const batch = first[0]
    const prefix = config.url + '/storage/v1/object/public/smmt-accounts-photos/'
    const path = batch.photo_url?.startsWith(prefix) ? batch.photo_url.slice(prefix.length) : ''
    if (path && /^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(path)) {
      const other = await db(config, 'smmt_entries?' + new URLSearchParams({ select: 'id', photo_url: 'eq.' + batch.photo_url, batch_id: 'neq.' + batch.batch_id, limit: '1' }))
      if (!other.length) await removeFiles('smmt-accounts-photos', [path])
    }
    const deleted = await db(config, 'smmt_entries?batch_id=eq.' + batch.batch_id + '&folder_id=eq.' + batch.folder_id, {
      method: 'DELETE', headers: { Prefer: 'return=representation' }
    })
    entries = deleted.length
  }
  if (items.length) {
    await removeFiles(MEDIA_BUCKET, items.map(item => item.object_path))
    const deleted = await db(config, 'smmt_media_items?id=in.(' + items.map(item => item.id).join(',') + ')', {
      method: 'DELETE', headers: { Prefer: 'return=representation' }
    })
    memories = deleted.length
  }
  let folders = 0, done = false
  if (!first.length && !items.length) {
    const folderFilter = folder ? '&id=eq.' + folder : ''
    const [accounts, galleries] = await Promise.all([
      db(config, 'smmt_folders?select=id&limit=100' + folderFilter),
      db(config, 'smmt_media_folders?select=id&limit=100' + folderFilter)
    ])
    const deletedIds = new Set()
    for (const [table, rows] of [['smmt_media_folders', galleries], ['smmt_folders', accounts]]) {
      if (!rows.length) continue
      await db(config, table + '?id=in.(' + rows.map(row => row.id).join(',') + ')', { method: 'DELETE' })
      rows.forEach(row => deletedIds.add(row.id))
    }
    folders = deletedIds.size
    done = accounts.length < 100 && galleries.length < 100
  }
  return json(res, 200, { entries, memories, folders, done })
}
