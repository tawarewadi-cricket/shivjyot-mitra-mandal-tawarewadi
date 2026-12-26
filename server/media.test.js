import test from 'node:test'
import assert from 'node:assert/strict'
import { mediaFolders, mediaExtension, mediaKind } from './media.js'

test('gallery includes existing and separate photo folders without duplicates', () => {
  const folders = mediaFolders([{ id: 'a', name: 'Ground' }], [{ id: 'a', name: 'Ground' }, { id: 'b', name: 'Memories' }])
  assert.deepEqual(folders.map(f => f.id), ['a', 'b'])
})
test('photos and videos have separate gallery types', () => {
  assert.equal(mediaKind('image/jpeg'), 'image')
  assert.equal(mediaKind('video/mp4'), 'video')
  assert.equal(mediaExtension('video/quicktime'), 'mov')
  assert.equal(mediaExtension('text/plain'), '')
})
