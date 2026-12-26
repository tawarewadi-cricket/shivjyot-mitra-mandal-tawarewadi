import { mkdir, writeFile, stat, unlink } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { MAX_MEDIA, mediaExtension, mediaKind, mediaFolders } from './media.js'

const dir = resolve('.local-data', 'media')
export async function serveLocalMedia(path, res, req) {
  const file = path.slice('/local-media/'.length)
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|webm|mov)$/i.test(file)) { res.writeHead(404); return res.end() }
  const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' }
  try {
    const location = resolve(dir, file), { size } = await stat(location)
    const headers = { 'Content-Type': types[file.split('.').at(-1)], 'Accept-Ranges': 'bytes' }
    const range = req?.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if (range) {
      const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      if (start > end || start >= size) { res.writeHead(416, { 'Content-Range': 'bytes */' + size }); return res.end() }
      res.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${size}` })
      return createReadStream(location, { start, end }).pipe(res)
    }
    res.writeHead(200, { ...headers, 'Content-Length': size })
    createReadStream(location).pipe(res)
  } catch { res.writeHead(404); res.end() }
}
export async function localMediaRoute(req, res, resource, { readStore, changeStore, body, json, fail, UUID, signedIn }) {
  const url = new URL(req.url, 'http://localhost')
  const store = await readStore()
  const folders = mediaFolders(store.folders, store.mediaFolders || [])
  if (resource === 'media-folders' && req.method === 'GET') return json(res, 200, { folders })
  if (resource === 'media-folders' && req.method === 'POST') {
    const input = await body(req)
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 100) fail(400, 'Enter a folder name up to 100 characters.')
    const folder = { id: randomUUID(), name: input.name.trim(), created_at: new Date().toISOString() }
    await changeStore(data => { (data.mediaFolders ||= []).push(folder) })
    return json(res, 201, { folder })
  }
  if (resource === 'media-items' && req.method === 'GET') {
    const folder = url.searchParams.get('folder')
    if (!UUID.test(folder || '')) fail(400, 'Invalid folder.')
    return json(res, 200, { items: (store.mediaItems || []).filter(x => x.folder_id === folder && x.ready)
      .map(x => ({ ...x, url: '/local-media/' + x.object_path })).reverse() })
  }
  if (resource === 'media-prepare' && req.method === 'POST') {
    const input = await body(req)
    if (!folders.some(f => f.id === input.folder_id)) fail(404, 'Folder not found.')
    if (!mediaExtension(input.mime) || !Number.isSafeInteger(input.size) || input.size <= 0 || input.size > MAX_MEDIA) fail(400, 'Choose a supported photo or video up to 50 MB.')
    const id = randomUUID(), object_path = id + '.' + mediaExtension(input.mime)
    const item = { id, folder_id: input.folder_id, kind: mediaKind(input.mime), mime: input.mime, size: input.size, object_path, ready: false, created_at: new Date().toISOString() }
    await changeStore(data => { (data.mediaItems ||= []).push(item) })
    return json(res, 201, { id, uploadUrl: '/api/index?resource=media-local-upload&id=' + id })
  }
  if (resource === 'media-local-upload' && req.method === 'POST') {
    const item = (store.mediaItems || []).find(x => x.id === url.searchParams.get('id') && !x.ready)
    if (!item || req.headers['content-type'] !== item.mime) fail(400, 'Invalid upload.')
    const chunks = []; let size = 0
    for await (const chunk of req) { size += chunk.length; if (size > MAX_MEDIA) fail(413, 'File too large.'); chunks.push(chunk) }
    if (size !== item.size) fail(400, 'Upload size does not match.')
    await mkdir(dir, { recursive: true })
    await writeFile(resolve(dir, item.object_path), Buffer.concat(chunks))
    return json(res, 200, { ok: true })
  }
  if (resource === 'media-complete' && req.method === 'POST') {
    const input = await body(req)
    const item = (store.mediaItems || []).find(x => x.id === input.id)
    if (!item) fail(404, 'Media item not found.')
    const info = await stat(resolve(dir, item.object_path)).catch(() => null)
    if (!info || info.size !== item.size) fail(400, 'Upload was not found.')
    await changeStore(data => { data.mediaItems.find(x => x.id === item.id).ready = true })
    return json(res, 200, { ok: true })
  }
  if (resource === 'media-delete' && req.method === 'POST') {
    if (!signedIn(req)) fail(401, 'Please sign in as admin.')
    const input = await body(req)
    if (!UUID.test(input.id || '')) fail(400, 'Invalid media item.')
    const item = (store.mediaItems || []).find(x => x.id === input.id)
    if (!item) fail(404, 'Media item not found.')
    try { await unlink(resolve(dir, item.object_path)) } catch (err) { if (err.code !== 'ENOENT') throw err }
    await changeStore(data => { data.mediaItems = (data.mediaItems || []).filter(x => x.id !== input.id) })
    return json(res, 200, { ok: true })
  }
  fail(404, 'Media option not found.')
}
