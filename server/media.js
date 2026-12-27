export const MEDIA_BUCKET = 'smmt-memories'
export const MAX_MEDIA = 50 * 1024 * 1024
const formats = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov'
}
export const mediaExtension = mime => formats[mime] || ''
export const mediaKind = mime => mediaExtension(mime) ? mime.split('/')[0] : ''
export function mediaFolders(accounts = [], memories = []) {
  const map = new Map([...accounts, ...memories].map(f => [f.id, { id: f.id, name: f.name, created_at: f.created_at }]))
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
}
export async function mediaRoute(req, res, resource, config, deps) {
  const { db, list, request, body, json, fail, UUID, randomUUID, admin, guard } = deps
  const url = new URL(req.url, 'http://localhost')
  if (resource === 'media-folders' && req.method === 'GET') {
    const [accounts, memories] = await Promise.all([
      list(config, 'smmt_folders', { select: 'id,name,created_at', order: 'created_at.desc,id.desc' }),
      list(config, 'smmt_media_folders', { select: 'id,name,created_at', order: 'created_at.desc,id.desc' })
    ])
    return json(res, 200, { folders: mediaFolders(accounts, memories) })
  }
  if (resource === 'media-folders' && req.method === 'POST') {
    const input = await body(req)
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 100) fail(400, 'Enter a folder name up to 100 characters.')
    const rows = await db(config, 'smmt_media_folders', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ name: input.name.trim() }) })
    return json(res, 201, { folder: rows[0] })
  }
  if (resource === 'media-items' && req.method === 'GET') {
    const folder = url.searchParams.get('folder')
    if (!UUID.test(folder || '')) fail(400, 'Invalid folder.')
    const items = await list(config, 'smmt_media_items', { select: 'id,folder_id,kind,mime,object_path,created_at', folder_id: 'eq.' + folder, ready: 'eq.true', order: 'created_at.desc,id.desc' })
    return json(res, 200, { items: items.map(item => ({ ...item, url: config.url + '/storage/v1/object/public/' + MEDIA_BUCKET + '/' + item.object_path })) })
  }
  if (resource === 'media-prepare' && req.method === 'POST') {
    const input = await body(req)
    if (!UUID.test(input.folder_id || '') || !mediaExtension(input.mime) || !Number.isSafeInteger(input.size) || input.size <= 0 || input.size > MAX_MEDIA) fail(400, 'Choose a supported photo or video up to 50 MB.')
    const filter = '?id=eq.' + input.folder_id + '&select=id,name,created_at'
    let folders = await db(config, 'smmt_media_folders' + filter)
    if (!folders.length) {
      folders = await db(config, 'smmt_folders' + filter)
      if (!folders.length) fail(404, 'Folder not found.')
      await db(config, 'smmt_media_folders?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates' }, body: JSON.stringify(folders[0]) })
    }
    const id = randomUUID(), path = id + '.' + mediaExtension(input.mime)
    const signed = await request(config, '/storage/v1/object/upload/sign/' + MEDIA_BUCKET + '/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    if (!signed.ok) fail(502, 'Could not prepare media upload. Check the media bucket setup.')
    const result = await signed.json()
    if (typeof result.url !== 'string' || !result.url.startsWith('/object/upload/sign/')) fail(502, 'Invalid upload response.')
    await db(config, 'smmt_media_items', { method: 'POST', body: JSON.stringify({ id, folder_id: input.folder_id, kind: mediaKind(input.mime), mime: input.mime, object_path: path, ready: false }) })
    return json(res, 201, { id, uploadUrl: config.url + '/storage/v1' + result.url })
  }
  if (resource === 'media-complete' && req.method === 'POST') {
    const input = await body(req)
    if (!UUID.test(input.id || '')) fail(400, 'Invalid media item.')
    const rows = await db(config, 'smmt_media_items?id=eq.' + input.id + '&select=id,mime,object_path')
    if (!rows.length) fail(404, 'Media item not found.')
    const head = await request(config, '/storage/v1/object/public/' + MEDIA_BUCKET + '/' + rows[0].object_path, { method: 'HEAD' })
    if (!head.ok || Number(head.headers.get('content-length')) > MAX_MEDIA) fail(400, 'Upload was not found or exceeds the size limit.')
    await db(config, 'smmt_media_items?id=eq.' + input.id, { method: 'PATCH', body: JSON.stringify({ ready: true }) })
    return json(res, 200, { ok: true })
  }
  if (resource === 'media-delete' && req.method === 'POST') {
    await admin(req, config)
    const input = await body(req)
    if (!UUID.test(input.id || '')) fail(400, 'Invalid media item.')
    const rows = await db(config, 'smmt_media_items?id=eq.' + input.id + '&select=id,folder_id,object_path')
    if (!rows.length) fail(404, 'Media item not found.')
    await guard?.(req, config, rows[0].folder_id)
    const removed = await request(config, '/storage/v1/object/' + MEDIA_BUCKET, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: [rows[0].object_path] })
    })
    if (!removed.ok) fail(502, 'The photo or video could not be deleted. Try again.')
    await db(config, 'smmt_media_items?id=eq.' + input.id, { method: 'DELETE' })
    return json(res, 200, { ok: true })
  }
  fail(404, 'Media option not found.')
}
