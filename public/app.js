import { exportBar } from './extras.js'
import { readListPhoto, parseList } from './ocr.js'
import { bilingual } from './bilingual.js'

const app = document.querySelector('#app')
const state = {
  folders: [], folder: '', homeFolder: '', entries: [], recent: [], signedIn: false, checked: false,
  category: 'collection', message: '', error: false, busy: false,
  draft: { names: '', amounts: [], date: today(), description: '', photo: '' }
}
let entryRequest = 0
let photoFolder = ''
let photoRequest = 0
const folderIcon = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>'
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
function today() {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}
function dateLabel(date) {
  const d = new Date(date + 'T12:00:00')
  return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}
function el(tag, text, className) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (className) node.className = className
  return node
}
async function photoForReading(file) {
  const image = await createImageBitmap(file)
  const scale = Math.min(1, 2000 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.85)
}
// Bigger, grey, shadow-free and without long ruled lines, so OCR reads better.
async function cleanForOcr(file) {
  const image = await createImageBitmap(file)
  const scale = Math.min(2, 2200 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  const width = canvas.width = Math.round(image.width * scale)
  const height = canvas.height = Math.round(image.height * scale)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(image, 0, 0, width, height)
  const original = context.getImageData(0, 0, width, height)
  context.filter = 'blur(20px)'
  context.drawImage(image, 0, 0, width, height)
  const background = context.getImageData(0, 0, width, height).data
  const pixels = original.data
  const grey = (data, i) => 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]
  for (let i = 0; i < pixels.length; i += 4) {
    const level = grey(pixels, i) / Math.max(1, grey(background, i))
    pixels[i] = pixels[i + 1] = pixels[i + 2] = Math.max(0, Math.min(255, (level - 0.55) * 640))
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0, start = 0; x <= width; x++) {
      if (x < width && pixels[(y * width + x) * 4] < 200) continue
      if (x - start > width * 0.2) for (let k = start; k < x; k++) pixels.fill(255, (y * width + k) * 4, (y * width + k) * 4 + 3)
      start = x + 1
    }
  }
  context.filter = 'none'
  context.putImageData(original, 0, 0)
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  return new File([blob], 'list.png', { type: 'image/png' })
}
const folderCodes = new Map()
async function api(resource, data, query = {}) {
  const params = new URLSearchParams({ resource, ...query })
  let code = ''
  for (;;) {
    const response = await fetch('/api/index?' + params, data === undefined ? {} : {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(code && { 'X-Folder-Code': encodeURIComponent(code) }) }, body: JSON.stringify(data)
    })
    const result = await response.json().catch(() => ({}))
    if (response.ok) return result
    if (result.needCode) {
      const saved = folderCodes.get(result.needCode)
      if (saved && saved !== code) { code = saved; continue }
      folderCodes.delete(result.needCode)
      code = (window.prompt((code ? 'Wrong code. ' : '') + 'Enter the code for this folder:') || '').trim()
      if (code) { folderCodes.set(result.needCode, code); continue }
    }
    throw new Error(result.error || 'Request failed. Please try again.')
  }
}
function notify(message, error = false) {
  state.message = message
  state.error = error
  document.querySelector('#feedback')?.remove()
  if (message) {
    const notice = el('div', message, 'notice section' + (error ? ' error' : ''))
    notice.id = 'feedback'
    notice.setAttribute('role', error ? 'alert' : 'status')
    app.prepend(notice)
  }
}
function isAdmin() { return location.hash === '#admin' }
function nav() {
  bilingual(document.querySelector('.site-header'))
  document.querySelector('#home-nav').classList.toggle('active', !isAdmin() && !isPhotos())
  document.querySelector('#admin-nav').classList.toggle('active', isAdmin())
  document.querySelector('#photos-nav').classList.toggle('active', isPhotos())
}
function isPhotos() { return location.hash === '#photos' }
function descriptionLines(text) {
  return (text || '').replace(/\s+(Original reason:|Move reason:)/g, '\n$1')
}
async function renderPhotos() {
  const requestId = ++photoRequest
  app.innerHTML = '<section class="panel"><h1>Photos & Videos</h1><p class="muted" data-photo-status>Loading folders…</p></section>'
  bilingual(app)
  const current = () => isPhotos() && requestId === photoRequest
  try {
    const { folders } = await api('media-folders')
    if (!current()) return
    const folder = folders.find(f => f.id === photoFolder)
    if (!folder) photoFolder = ''
    app.replaceChildren()
    if (!folder) {
      const panel = el('section', null, 'panel')
      panel.append(el('h1', 'Photos & Videos'), el('p', 'Open a folder to view or add memories.', 'muted'))
      const form = el('form', null, 'row')
      const label = el('label', 'New photo folder')
      const input = el('input'); input.required = true; input.maxLength = 100; input.placeholder = 'Folder name'
      label.append(input)
      const create = el('button', 'Create folder', 'button'); create.type = 'submit'
      form.append(label, create)
      const status = el('p', '', 'muted'); status.setAttribute('role', 'status')
      form.onsubmit = async event => {
        event.preventDefault(); create.disabled = true
        try { const result = await api('media-folders', { name: input.value }); photoFolder = result.folder.id; if (current()) renderPhotos() }
        catch (err) { status.textContent = err.message }
        finally { create.disabled = false }
      }
      panel.append(form, status)
      const grid = el('div', null, 'folder-grid section')
      if (!folders.length) grid.append(el('p', 'No folders yet.', 'muted'))
      for (const f of folders) {
        const button = el('button', null, 'folder'); button.type = 'button'
        const icon = el('span', null, 'folder-icon'); icon.innerHTML = folderIcon
        button.append(icon, el('strong', f.name))
        button.onclick = () => { photoFolder = f.id; renderPhotos() }
        grid.append(button)
      }
      panel.append(grid); app.append(panel); bilingual(app)
      return
    }
    const back = el('button', '← All photo folders', 'button secondary'); back.type = 'button'
    back.onclick = () => { photoFolder = ''; renderPhotos() }
    const panel = el('section', null, 'panel section')
    const folderTitle = el('h1', folder.name); folderTitle.dataset.noTranslate = ''
    panel.append(folderTitle)
    const label = el('label', 'Add photos or videos')
    const input = el('input'); input.type = 'file'; input.multiple = true
    input.accept = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime'
    label.append(input)
    const status = el('p', 'Up to 50 MB per file.', 'muted'); status.setAttribute('role', 'status')
    const grid = el('div', null, 'memory-grid')
    panel.append(label, status, grid); app.append(back, panel); bilingual(app)
    const showItems = async () => {
      const { items } = await api('media-items', undefined, { folder: folder.id })
      if (!current()) return
      grid.replaceChildren()
      if (!items.length) grid.append(el('p', 'No photos or videos yet.', 'muted'))
      for (const item of items) {
        const card = el('div', null, 'memory-card')
        const media = el(item.kind === 'video' ? 'video' : 'img')
        media.src = item.url
        if (item.kind === 'video') { media.controls = true; media.preload = 'metadata' }
        else { media.alt = 'Memory from ' + folder.name; media.loading = 'lazy' }
        card.append(media)
        if (state.signedIn) {
          const actions = el('div', null, 'memory-actions')
          const remove = el('button', 'Delete ' + (item.kind === 'video' ? 'video' : 'photo'), 'button secondary')
          remove.type = 'button'
          remove.onclick = async () => {
            if (!window.confirm('Permanently delete this ' + (item.kind === 'video' ? 'video' : 'photo') + '?')) return
            remove.disabled = true
            try {
              await api('media-delete', { id: item.id })
              status.textContent = 'Deleted.'
              await showItems()
            } catch (err) { status.textContent = err.message; remove.disabled = false }
          }
          actions.append(remove); card.append(actions)
        }
        grid.append(card)
      }
      bilingual(grid)
    }
    input.onchange = async () => {
      const files = [...input.files]; if (!files.length) return
      input.disabled = true
      let saved = 0
      const errors = []
      for (const file of files) {
        status.textContent = 'Uploading ' + (saved + errors.length + 1) + ' of ' + files.length + '…'
        try {
          if (file.size > 50 * 1024 * 1024) throw new Error('File exceeds 50 MB.')
          const prepared = await api('media-prepare', { folder_id: folder.id, mime: file.type, size: file.size })
          const response = await fetch(prepared.uploadUrl, { method: prepared.uploadUrl.startsWith('/api/') ? 'POST' : 'PUT', headers: { 'Content-Type': file.type }, body: file })
          if (!response.ok) throw new Error('Upload failed.')
          await api('media-complete', { id: prepared.id })
          saved++
        } catch (err) { errors.push(file.name + ': ' + err.message) }
      }
      if (!current()) return
      input.disabled = false; input.value = ''
      status.textContent = saved + ' uploaded.' + (errors.length ? ' ' + errors.join(' ') : '')
      try { await showItems() } catch (err) { status.textContent += ' ' + err.message }
    }
    await showItems()
  } catch (err) {
    if (current()) {
      const status = app.querySelector('[data-photo-status]') || el('p', '', 'notice error')
      status.textContent = err.message + ' Check the Photos setup and try again.'
      if (!status.isConnected) app.append(status)
    }
  }
}
async function loadFolders() {
  const { folders } = await api('folders')
  state.folders = folders
  if (!folders.some(f => f.id === state.folder)) state.folder = ''
}
async function loadEntries() {
  const seq = ++entryRequest
  const folder = state.folder
  state.entries = []
  if (!folder) return
  const { entries } = await api('entries', undefined, { folder })
  if (seq === entryRequest && folder === state.folder) state.entries = entries
}
async function loadRecent() {
  const { entries } = await api('recent')
  state.recent = entries
}
async function refreshEntryViews() {
  await Promise.all([loadEntries(), loadRecent()])
}
function editEntry(entry) {
  const dialog = el('dialog', null, 'edit-dialog')
  dialog.innerHTML = `
    <form>
      <h2>Edit entry</h2>
      <label>Name<input name="name" required maxlength="100"></label>
      <label>Amount<input name="amount" type="number" min="0.01" max="9999999999.99" step="0.01" required></label>
      <label>Date<input name="date" type="date" required></label>
      <label>Description<textarea name="description"></textarea></label>
      <div class="row">
        <button class="button" type="submit">Save changes</button>
        <button class="button secondary" type="button" data-cancel>Cancel</button>
      </div>
      <p class="notice error" data-error hidden></p>
    </form>`
  const form = dialog.querySelector('form')
  const input = form.elements.name
  input.value = entry.name
  form.elements.amount.value = entry.amount
  form.elements.date.value = entry.entry_date
  form.elements.description.value = entry.description || ''
  form.elements.description.required = entry.category === 'own_expense'
  form.elements.description.maxLength = entry.category === 'own_expense' ? 1200 : 2000
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close()
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  form.onsubmit = async (event) => {
    event.preventDefault()
    const button = form.querySelector('[type=submit]')
    const error = form.querySelector('[data-error]')
    button.disabled = true
    error.hidden = true
    try {
      await api('update-entry', {
        id: entry.id, name: input.value, amount: form.elements.amount.value,
        date: form.elements.date.value, description: form.elements.description.value
      })
      dialog.close()
      await refreshEntryViews()
      render()
      notify('Entry updated.')
    } catch (err) {
      error.textContent = err.message
      error.hidden = false
      if (!dialog.isConnected) notify(err.message, true)
    } finally { button.disabled = false }
  }
  document.body.append(dialog)
  bilingual(dialog)
  dialog.showModal()
  input.select()
}
function moveOwnExpense(entry) {
  const dialog = el('dialog', null, 'edit-dialog')
  dialog.innerHTML = `
    <form>
      <h2>Move own expense</h2>
      <p data-entry></p>
      <label>Move to<select name="category"><option value="expense">Expenses</option><option value="collection">Collections</option></select></label>
      <label>Reason for move<textarea name="reason" required maxlength="500" placeholder="Enter the reason"></textarea></label>
      <label data-reimbursement><input type="checkbox" name="reimbursed"> Reimbursement has been paid to this person</label>
      <p class="hint" data-preview></p>
      <p class="notice error" data-error hidden></p>
      <div class="row"><button class="button" type="submit">Move entry</button><button class="button secondary" type="button" data-cancel>Cancel</button></div>
    </form>`
  const form = dialog.querySelector('form')
  const category = form.elements.category, reason = form.elements.reason, reimbursed = form.elements.reimbursed
  dialog.querySelector('[data-entry]').textContent = entry.name + ' · ' + currency.format(Number(entry.amount))
  const updatePreview = () => {
    const expense = category.value === 'expense'
    dialog.querySelector('[data-reimbursement]').hidden = !expense
    reimbursed.required = expense
    dialog.querySelector('[data-preview]').textContent = (expense ? 'Reimbursed ' + entry.name + ' for a personal expense.' : 'Recorded as a contribution from ' + entry.name + '.') + '\nOriginal reason: ' + (entry.description || '') + (reason.value.trim() ? '\nMove reason: ' + reason.value.trim() : '')
  }
  category.onchange = updatePreview
  reason.oninput = updatePreview
  updatePreview()
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close()
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  form.onsubmit = async event => {
    event.preventDefault()
    const button = form.querySelector('[type=submit]'), error = dialog.querySelector('[data-error]')
    button.disabled = true; error.hidden = true
    try {
      await api('move-own-expense', { id: entry.id, category: category.value, reason: reason.value, reimbursed: reimbursed.checked })
      dialog.close()
      await refreshEntryViews()
      render()
      notify('Entry moved. Folder totals updated.')
    } catch (err) {
      if (!dialog.isConnected) notify(err.message, true)
      else { error.textContent = err.message; error.hidden = false }
    } finally { button.disabled = false }
  }
  document.body.append(dialog)
  bilingual(dialog)
  dialog.showModal()
}
function showPhoto(url, name) {
  const dialog = document.querySelector('#photo-dialog')
  const img = document.querySelector('#large-photo')
  img.src = url
  img.alt = name + ' photo'
  dialog.showModal()
}
document.querySelector('#close-photo').onclick = () => document.querySelector('#photo-dialog').close()
document.querySelector('#photo-dialog').addEventListener('close', () => document.querySelector('#large-photo').removeAttribute('src'))

function renderTables(target, home = false, recent = false) {
  target.replaceChildren()
  if (!recent && !state.folder) {
    target.append(el('p', 'Select a folder to see entries.', 'empty'))
    return
  }
  if (!recent) target.append(exportBar(state.folders.find(f => f.id === state.folder)?.name || 'folder', state.entries))
  const grid = el('div', null, 'tables')
  const categories = [['collection', 'Collections'], ['expense', 'Expenses']]
  if (!recent) categories.push(['own_expense', 'Own Expenses'])
  for (const [category, title] of categories) {
    let entries = (recent ? state.recent : state.entries).filter(e => e.category === category)
    const total = entries.reduce((sum, e) => sum + Number(e.amount), 0)
    if (recent) {
      const limit = 5
      entries = [...entries].sort((a, b) =>
        b.entry_date.localeCompare(a.entry_date) || b.created_at.localeCompare(a.created_at)).slice(0, limit)
    }
    const panel = el('section', null, 'panel')
    const head = el('div', null, 'section-head')
    const heading = el('div')
    heading.append(el('span', category === 'collection' ? 'Money received' : category === 'expense' ? 'Money spent' : 'Paid personally', 'pill ' + category), el('h2', title))
    if (recent) heading.append(el('p', 'Latest 5 entries', 'muted'))
    head.append(heading, el('strong', currency.format(total), 'amount'))
    panel.append(head)
    if (!entries.length) {
      panel.append(el('p', 'No ' + title.toLowerCase() + ' entries yet.', 'empty'))
      grid.append(panel)
      continue
    }
    const wrap = el('div', null, 'table-wrap')
    const table = el('table')
    const thead = el('thead'), tr = el('tr')
    const labels = ['#', 'Name', 'Amount', 'Date', 'Description', 'Photo']
    labels.push('Folder')
    if (state.signedIn) labels.push('Actions')
    for (const label of labels) tr.append(el('th', label))
    thead.append(tr)
    const tbody = el('tbody')
    for (const [index, entry] of entries.entries()) {
      const row = el('tr')
      row.append(el('td', String(index + 1)), el('td', entry.name), el('td', currency.format(Number(entry.amount)), 'amount'),
        el('td', dateLabel(entry.entry_date)), el('td', descriptionLines(entry.description), 'description-cell'))
      const photo = el('td')
      if (entry.photo_url) {
        const button = el('button', null, 'thumb')
        button.type = 'button'
        button.setAttribute('aria-label', 'View photo for ' + entry.name)
        const img = el('img')
        img.src = entry.photo_url
        img.alt = ''
        img.loading = 'lazy'
        button.append(img)
        button.onclick = () => showPhoto(entry.photo_url, entry.name)
        photo.append(button)
      } else photo.textContent = '—'
      row.append(photo)
      row.append(el('td', state.folders.find(f => f.id === entry.folder_id)?.name || '—'))
      if (state.signedIn) {
          const action = el('td')
          const actions = el('div', null, 'entry-actions')
          const edit = el('button', 'Edit', 'button secondary edit-entry')
          edit.type = 'button'
          edit.onclick = () => editEntry(entry)
          const button = el('button', null, 'delete-entry')
          button.type = 'button'
          button.title = 'Delete entry'
          button.setAttribute('aria-label', 'Delete ' + entry.name)
          button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7m4-7v7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
          button.onclick = async () => {
            if (!window.confirm('Permanently delete the entry for ' + entry.name + '?')) return
            button.disabled = true
            try {
              await api('delete-entry', { id: entry.id })
              await refreshEntryViews()
              render()
              notify('Entry deleted.')
            } catch (err) { notify(err.message, true); button.disabled = false }
          }
          actions.append(edit, button)
          if (entry.category === 'own_expense') {
            const move = el('button', 'Move', 'button secondary edit-entry')
            move.type = 'button'
            move.onclick = () => moveOwnExpense(entry)
            actions.prepend(move)
          }
          action.append(actions)
          row.append(action)
      }
      tbody.append(row)
    }
    table.append(thead, tbody)
    wrap.append(table)
    panel.append(wrap)
    grid.append(panel)
  }
  target.append(grid)
  if (!recent) {
    const collected = state.entries.filter(e => e.category === 'collection').reduce((sum, e) => sum + Number(e.amount), 0)
    const spent = state.entries.filter(e => e.category === 'expense').reduce((sum, e) => sum + Number(e.amount), 0)
    const balance = collected - spent
    const summary = el('section', null, 'panel folder-summary')
    summary.append(el('h2', 'Folder summary'))
    const cards = el('div', null, 'summary-grid')
    for (const [label, value, kind] of [
      ['Total Collections', collected, 'collection'],
      ['Total Expenses', spent, 'expense'],
      ['Remaining Balance', balance, balance < 0 ? 'expense' : 'balance'],
      ['Own Expenses · Pending', state.entries.filter(e => e.category === 'own_expense').reduce((sum, e) => sum + Number(e.amount), 0), 'own_expense']
    ]) {
      const card = el('div', null, 'summary-card ' + kind)
      card.append(el('span', label), el('strong', currency.format(value), 'amount'))
      cards.append(card)
    }
    summary.append(cards)
    target.append(summary)
  }
  bilingual(target)
}
function renderHome() {
  if (state.homeFolder) {
    const folder = state.folders.find(f => f.id === state.homeFolder)
    app.replaceChildren()
    const back = el('button', '← All folders', 'button secondary')
    back.type = 'button'
    back.onclick = () => { state.homeFolder = ''; render() }
    const heading = el('div', null, 'section')
    const folderTitle = el('h1', folder?.name || 'Folder'); folderTitle.dataset.noTranslate = ''
    heading.append(folderTitle)
    const tables = el('section', null, 'section')
    app.append(back, heading, tables)
    renderTables(tables, true)
    return
  }
  app.innerHTML = `
    <section class="section">
      <div class="section-head"><h2>Folders</h2></div>
      <div id="folders" class="folder-grid"></div>
    </section>
    <section class="section" id="recent-tables"></section>`
  const folders = app.querySelector('#folders')
  if (!state.folders.length) folders.append(el('p', 'No folders yet. Admin can create one.', 'muted'))
  for (const folder of state.folders) {
    const button = el('button', null, 'folder')
    button.type = 'button'
    const icon = el('span', null, 'folder-icon')
    icon.innerHTML = folderIcon
    button.append(icon, el('strong', folder.name))
    button.onclick = async () => {
      state.folder = folder.id
      state.homeFolder = folder.id
      state.entries = []
      render()
      try { await loadEntries(); if (!isAdmin()) render() }
      catch (err) { notify(err.message, true) }
    }
    folders.append(button)
  }
  renderTables(app.querySelector('#recent-tables'), true, true)
}
function renderLogin() {
  app.innerHTML = `
    <section class="panel login">
      <div class="eyebrow" style="color:#855715">Management</div>
      <h1>Admin login</h1>
      <form autocomplete="off" id="login-form">
        <label>Admin name<input autocomplete="off" readonly data-nosave name="name" required maxlength="100"></label>
        <label>User Name<input autocomplete="off" readonly data-nosave name="username" required maxlength="50"></label>
        <label>Secret code<input autocomplete="off" readonly data-nosave name="code" type="password" required maxlength="128"></label>
        <label>Password<input autocomplete="new-password" readonly data-nosave name="password" type="password" required maxlength="1024"></label>
        <button class="button" type="submit">Sign in</button>
      </form>
    </section>`
  // Inputs stay read-only until tapped, so the browser does not fill in the last user's login.
  try { app.querySelector('[data-nosave][name=name]').value = localStorage.getItem('adminName') || '' } catch {}
  app.querySelectorAll('[data-nosave]').forEach(input => { input.onfocus = () => input.removeAttribute('readonly') })
  app.querySelector('form').onsubmit = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const button = form.querySelector('button:not([aria-pressed])')
    button.disabled = true
    try {
      await api('login', values)
      try { localStorage.setItem('adminName', values.name) } catch {}
      state.signedIn = true
      state.message = ''
      render()
    } catch (err) { notify(err.message, true) }
    finally { button.disabled = false }
  }
}
function names() {
  return state.draft.names.split(/\r?\n/).map(x => x.trim()).filter(Boolean)
}
function renderAmounts() {
  const target = app.querySelector('#amounts')
  if (!target) return
  target.replaceChildren()
  const list = state.draft.names ? state.draft.names.split(/\r?\n/) : []
  if (list.length) {
    const header = el('div', null, 'entry-row entry-row-head')
    header.append(el('strong', 'Name or item'), el('strong', 'Amount'), el('span', ''))
    target.append(header)
  }
  list.forEach((name, index) => {
    const row = el('div', null, 'entry-row')
    const nameField = el('input')
    nameField.type = 'text'; nameField.maxLength = 100; nameField.required = true
    nameField.value = name
    nameField.setAttribute('aria-label', 'Name or item ' + (index + 1))
    nameField.oninput = () => {
      list[index] = nameField.value
      state.draft.names = list.join('\n')
      const bulk = app.querySelector('#names')
      if (bulk) bulk.value = state.draft.names
    }
    const input = el('input')
    input.type = 'number'; input.min = '0.01'; input.max = '9999999999.99'; input.step = '0.01'
    input.required = true
    input.value = state.draft.amounts[index] || ''
    input.setAttribute('aria-label', 'Amount for ' + name)
    input.oninput = () => { state.draft.amounts[index] = input.value }
    const remove = el('button', null, 'delete-entry')
    remove.type = 'button'
    remove.title = 'Remove this unsaved entry'
    remove.setAttribute('aria-label', 'Remove entry ' + (index + 1))
    remove.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7m4-7v7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    remove.onclick = () => {
      const current = [...list]
      current.splice(index, 1)
      state.draft.amounts.splice(index, 1)
      state.draft.names = current.join('\n')
      const bulk = app.querySelector('#names')
      if (bulk) bulk.value = state.draft.names
      renderAmounts()
    }
    row.append(nameField, input, remove)
    target.append(row)
  })
}
function renderPhotoPreview() {
  const target = app.querySelector('#photo-preview')
  if (!target) return
  target.replaceChildren()
  if (!state.draft.photo) return
  const img = el('img', null, 'photo-preview')
  img.src = state.draft.photo; img.alt = 'Selected photo'
  const remove = el('button', 'Remove photo', 'button secondary')
  remove.type = 'button'
  remove.onclick = () => {
    state.draft.photo = ''
    app.querySelector('#photo').value = ''
    renderPhotoPreview()
  }
  target.append(img, remove)
}
function confirmPurge(scope, folder) {
  const phrase = scope === 'all' ? 'DELETE ALL DATA' : 'DELETE FOLDER DATA'
  const dialog = el('dialog', null, 'edit-dialog')
  dialog.innerHTML = `
    <form>
      <h2>Delete all data</h2>
      <p data-scope></p>
      <p>This permanently deletes the folder or folders, their Collections, Expenses, Own Expenses and gallery photos/videos.</p>
      <label>Type the confirmation phrase<input name="confirmation" autocomplete="off" required></label>
      <p class="hint" data-phrase></p>
      <label data-code-field>Folder code<input name="code" type="password" autocomplete="off" maxlength="100"></label>
      <p class="notice error" data-error hidden></p>
      <div class="row"><button class="button danger" type="submit">Delete all data</button><button class="button secondary" type="button" data-cancel>Cancel</button></div>
      <p class="hint" data-progress role="status"></p>
    </form>`
  const form = dialog.querySelector('form'), error = dialog.querySelector('[data-error]')
  const cancel = dialog.querySelector('[data-cancel]'), submit = form.querySelector('[type=submit]')
  dialog.querySelector('[data-scope]').textContent = scope === 'all' ? 'Scope: all folders and gallery memories.' : 'Scope: ' + folder.name
  dialog.querySelector('[data-phrase]').textContent = 'Type ' + phrase + ' to confirm.'
  if (scope === 'all') dialog.querySelector('[data-code-field]').remove()
  let running = false, entries = 0, memories = 0, folders = 0
  cancel.onclick = () => dialog.close()
  dialog.addEventListener('cancel', event => { if (running) event.preventDefault() })
  dialog.addEventListener('close', () => dialog.remove(), { once: true })
  form.onsubmit = async event => {
    event.preventDefault()
    if (running) return
    if (form.elements.confirmation.value !== phrase) { error.textContent = 'The confirmation phrase does not match.'; error.hidden = false; return }
    const code = form.elements.code?.value.trim()
    if (code) folderCodes.set(folder.id, code)
    running = true; submit.disabled = true; cancel.disabled = true; error.hidden = true
    try {
      while (true) {
        const result = await api('purge-data', { scope, folder_id: folder?.id, confirmation: phrase })
        entries += result.entries; memories += result.memories; folders += result.folders || 0
        dialog.querySelector('[data-progress]').textContent = entries + ' entries, ' + memories + ' memories and ' + folders + ' folders deleted.'
        if (result.done) break
      }
      dialog.close()
      await loadFolders()
      await refreshEntryViews()
      render()
      notify('Deleted ' + entries + ' entries, ' + memories + ' memories and ' + folders + ' folders.')
    } catch (err) {
      error.textContent = err.message + ' Deletion may be partial. Retry to continue.'; error.hidden = false
      if (!dialog.isConnected) notify(err.message, true)
    } finally { running = false; submit.disabled = false; cancel.disabled = false }
  }
  document.body.append(dialog); bilingual(dialog); dialog.showModal()
}
function setupPurgeControls() {
  const select = app.querySelector('#purge-folder'), button = app.querySelector('#purge-folder-button')
  let folders = [...state.folders]
  const fill = () => {
    select.replaceChildren(new Option('Select folder', ''))
    for (const folder of folders) select.append(new Option(folder.name, folder.id))
    button.disabled = true
  }
  fill()
  api('media-folders').then(result => {
    if (!select.isConnected) return
    folders = result.folders; fill()
  }).catch(() => {})
  select.onchange = () => { button.disabled = !select.value }
  button.onclick = () => {
    const folder = folders.find(f => f.id === select.value)
    if (folder) confirmPurge('folder', folder)
  }
  app.querySelector('#purge-all').onclick = () => confirmPurge('all')
}
function renderAdmin() {
  app.innerHTML = `
    <section class="section-head">
      <div><h1>Admin dashboard</h1><p class="muted">Manage folders and account entries.</p></div>
      <button class="button secondary" id="logout" type="button">Sign out</button>
    </section>
    <div class="admin-grid">
      <section class="panel">
        <h2 data-no-translate>Create folder</h2>
        <form id="folder-form" class="row">
          <label>Folder name<input name="name" maxlength="100" required placeholder="e.g. Tournament 2026"></label>
          <label>Set code for folder<input name="code" required maxlength="100" autocomplete="off"></label>
          <button class="button" type="submit">Create folder</button>
        </form>
      </section>
      <section class="panel">
        <h2>Add entries</h2>
        <form id="entry-form">
          <div class="row">
            <label>Folder<select id="folder-select" required></select></label>
            <label>Date<input id="date" type="date" required></label>
          </div>
          <div class="segmented" id="categories">
            <button type="button" data-category="collection">Collections</button>
            <button type="button" data-category="expense">Expenses</button>
            <button type="button" data-category="own_expense">Own Expenses</button>
          </div>
          <div class="scan-box">
            <h3>Read list from photo</h3>
            <p class="hint">Choose a clear photo of the names and amounts. The text is read in your browser. Review it before saving.</p>
            <label>List photo<input id="list-photo" type="file" accept="image/jpeg,image/png,image/webp"></label>
            <p id="scan-status" class="hint" role="status"></p>
            <details id="scan-review" hidden>
              <summary>View or edit full photo text (optional)</summary>
              <p class="hint">You can edit individual names and amounts in the boxes below. Use this only to correct the full scanned text.</p>
              <label>Photo text<textarea id="scan-text"></textarea></label>
              <button class="button secondary" type="button" id="apply-scan">Use this text for entry boxes</button>
            </details>
            <p class="hint">Photo is read by Google Gemini first. If its free limit ends or it fails, OCR in your browser is used. Always check names and amounts.</p>
          </div>
          <label>Enter multiple names
            <textarea id="names" maxlength="11000" placeholder="Enter one name or item per line"></textarea>
          </label>
          <p class="hint">Check or edit each name and amount in the boxes below before saving.</p>
          <div class="entry-amounts" id="amounts"></div>
          <label><span id="description-label">Description (optional, shared by all entries)</span>
            <textarea id="description" maxlength="2000" placeholder="Add a description"></textarea>
          </label>
          <label>Photo (optional, shared by all entries)
            <input id="photo" type="file" accept="image/jpeg,image/png,image/webp">
          </label>
          <div id="photo-preview"></div>
          <button class="button gold" id="save-entry" type="submit">Save entries</button>
          <button class="button secondary" id="undo-entries" type="button">Undo entries</button>
          <p class="hint">Undo entries clears the current unsaved entries.</p>
        </form>
      </section>
      <section class="section"><div class="section-head"><h2>Saved entries</h2></div><div id="admin-tables"></div></section>
      <section class="panel purge-panel">
        <h2>Delete all data</h2>
        <p class="muted">Permanently remove folders, account entries and gallery memories.</p>
        <button type="button" class="button danger" id="purge-all">Delete all folders' data</button>
        <div class="row"><label>Folder<select id="purge-folder"></select></label>
          <button type="button" class="button danger" id="purge-folder-button">Delete folder data</button></div>
      </section>
    </div>`
  setupPurgeControls()
  const select = app.querySelector('#folder-select')
  select.append(new Option(state.folders.length ? 'Select folder' : 'Create a folder first', ''))
  for (const folder of state.folders) select.append(new Option(folder.name, folder.id))
  select.value = state.folder
  select.onchange = async () => {
    state.folder = select.value
    state.entries = []
    renderTables(app.querySelector('#admin-tables'))
    try { await loadEntries(); const target = app.querySelector('#admin-tables'); if (target) renderTables(target) }
    catch (err) { notify(err.message, true) }
  }
  const date = app.querySelector('#date'), nameInput = app.querySelector('#names')
  const description = app.querySelector('#description')
  date.value = state.draft.date
  nameInput.value = state.draft.names
  description.value = state.draft.description
  date.onchange = () => { state.draft.date = date.value }
  description.oninput = () => { state.draft.description = description.value }
  nameInput.oninput = () => { state.draft.names = nameInput.value; renderAmounts() }
  const scanInput = app.querySelector('#list-photo')
  const scanStatus = app.querySelector('#scan-status')
  const scanReview = app.querySelector('#scan-review')
  const scanText = app.querySelector('#scan-text')
  const saveButton = app.querySelector('#save-entry')
  const applyScan = () => {
    const rows = parseList(scanText.value)
    if (!rows.length) { scanStatus.textContent = 'No names found. Edit the text or enter names manually.'; return }
    if (rows.length > 100) { scanStatus.textContent = 'More than 100 rows found. Shorten the text before filling.'; return }
    if (state.draft.names.trim() && !window.confirm('Replace the current names and amounts with the scanned list?')) return
    state.draft.names = rows.map(row => row.name).join('\n')
    state.draft.amounts = rows.map(row => row.amount)
    nameInput.value = state.draft.names
    renderAmounts()
    scanStatus.textContent = rows.length + ' rows filled. Check every name and amount before saving.'
  }
  app.querySelector('#apply-scan').onclick = applyScan
  const showScanTotal = note => {
    const total = parseList(scanText.value).reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
    scanStatus.textContent = note + ' ' + scanStatus.textContent + ' Total: ₹' + total + ' (match it with the total in the photo).'
  }
  scanInput.onchange = async () => {
    const file = scanInput.files[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      scanStatus.textContent = 'Choose a JPG, PNG or WEBP photo up to 10 MB.'
      scanInput.value = ''
      return
    }
    scanInput.disabled = true
    saveButton.disabled = true
    app.querySelector('#undo-entries').disabled = true
    scanReview.hidden = true
    scanStatus.textContent = 'Reading the photo with Google Gemini…'
    let why = ''
    try {
      const ai = await api('read-list', { image: await photoForReading(file) }).catch(err => ({ fallback: 'error', detail: err.message }))
      if (!scanInput.isConnected) return
      if (ai.items?.length) {
        scanText.value = ai.items.map(item => item.name + (item.amount ? ' - ' + item.amount : '')).join('\n')
        scanReview.hidden = false
        applyScan()
        showScanTotal('Read by Google Gemini.')
        return
      }
      why = ai.fallback === 'limit' ? 'Gemini free limit reached. ' : ai.fallback === 'nokey' ? 'Gemini key is not set. ' : 'Gemini could not read the photo' + (ai.detail ? ' (' + ai.detail + ')' : '') + '. '
      why += 'Read with OCR instead. Please check carefully.'
      scanStatus.textContent = 'Loading OCR…'
      const result = await readListPhoto(await cleanForOcr(file), 'mixed', (status, progress) => {
        scanStatus.textContent = why + ' ' + status + ' ' + Math.round((progress || 0) * 100) + '%'
      })
      if (!scanInput.isConnected) return
      scanText.value = result.text
      scanReview.hidden = false
      if (!result.text.trim()) scanStatus.textContent = 'No text found. Try a clearer photo.'
      else if (result.paired) applyScan()
      else scanStatus.textContent = 'Could not reliably match rows. Review the text, put each name and amount on one line, then fill.'
      showScanTotal(why)
    } catch (err) {
      scanStatus.textContent = why + ' Photo reading failed. Check internet access or enter names manually.'
    } finally {
      scanInput.disabled = false
      saveButton.disabled = false
      const undo = app.querySelector('#undo-entries')
      if (undo) undo.disabled = false
      scanInput.value = ''
    }
  }
  app.querySelectorAll('[data-category]').forEach(button => {
    button.classList.toggle('active', button.dataset.category === state.category)
    button.onclick = () => {
      state.category = button.dataset.category
      updateDescriptionRequirement()
      app.querySelectorAll('[data-category]').forEach(b => b.classList.toggle('active', b === button))
    }
  })
  function updateDescriptionRequirement() {
    const own = state.category === 'own_expense'
    description.required = own
    description.maxLength = own ? 1200 : 2000
    app.querySelector('#description-label').textContent = own ? 'Reason for personal expense (required)' : 'Description (optional, shared by all entries)'
  }
  updateDescriptionRequirement()
  app.querySelector('#undo-entries').onclick = () => {
    if (!state.draft.names.trim() && !state.draft.description && !state.draft.photo) return
    if (!window.confirm('Clear all current unsaved entries?')) return
    state.draft.names = ''
    state.draft.amounts = []
    state.draft.description = ''
    state.draft.photo = ''
    nameInput.value = ''
    description.value = ''
    app.querySelector('#photo').value = ''
    scanInput.value = ''
    scanText.value = ''
    scanReview.hidden = true
    scanStatus.textContent = ''
    renderAmounts()
    renderPhotoPreview()
  }
  app.querySelector('#photo').onchange = async (event) => {
    const file = event.target.files[0]
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      event.target.value = ''
      return notify('Choose a JPG, PNG or WEBP photo up to 2 MB.', true)
    }
    const reader = new FileReader()
    reader.onload = () => { state.draft.photo = String(reader.result); renderPhotoPreview() }
    reader.onerror = () => notify('Unable to read photo.', true)
    reader.readAsDataURL(file)
  }
  app.querySelector('#folder-form').onsubmit = async (event) => {
    event.preventDefault()
    const form = event.currentTarget, button = form.querySelector('button:not([aria-pressed])')
    button.disabled = true
    try {
      const { folder } = await api('folders', { name: new FormData(form).get('name'), code: new FormData(form).get('code') })
      await loadFolders()
      state.folder = ''
      state.entries = []
      render()
      notify('Folder created.')
    } catch (err) { notify(err.message, true) }
    finally { button.disabled = false }
  }
  app.querySelector('#entry-form').onsubmit = async (event) => {
    event.preventDefault()
    if (state.busy) return
    if (state.draft.names.split(/\r?\n/).some(name => !name.trim())) return notify('Enter a name in every row or remove the empty row.', true)
    const list = names()
    if (!state.folder || !list.length || list.length > 100) return notify('Select a folder and enter 1–100 names.', true)
    const items = list.map((name, index) => ({ name, amount: state.draft.amounts[index] || '' }))
    const button = app.querySelector('#save-entry')
    state.busy = true; button.disabled = true
    try {
      const result = await api('entries', {
        folder_id: state.folder, category: state.category, items, date: state.draft.date,
        description: state.draft.description, photo: state.draft.photo
      })
      state.draft = { names: '', amounts: [], date: state.draft.date, description: '', photo: '' }
      await refreshEntryViews()
      render()
      notify(result.count + ' entries saved.')
    } catch (err) { notify(err.message, true) }
    finally { state.busy = false; button.disabled = false }
  }
  app.querySelector('#logout').onclick = async () => {
    try { await api('logout', {}) }
    catch (err) { return notify(err.message, true) }
    state.signedIn = false
    state.draft = { names: '', amounts: [], date: today(), description: '', photo: '' }
    state.message = ''
    render()
  }
  renderAmounts()
  renderPhotoPreview()
  renderTables(app.querySelector('#admin-tables'))
}
function render() {
  nav()
  if (isPhotos()) { renderPhotos(); return }
  if (isAdmin()) {
    if (!state.checked) { app.replaceChildren(el('p', 'Checking session…', 'muted')); return }
    if (state.signedIn) renderAdmin()
    else renderLogin()
  } else renderHome()
  bilingual(app)
  if (state.message) notify(state.message, state.error)
}
window.addEventListener('hashchange', () => {
  state.message = ''
  if (!isAdmin()) state.homeFolder = ''
  else { state.folder = ''; state.entries = [] }
  render()
})
async function init() {
  app.append(el('p', 'Loading accounts…', 'muted'))
  nav()
  const session = api('session').then(result => { state.signedIn = result.signedIn })
    .catch(() => {}).finally(() => { state.checked = true })
  try {
    await loadFolders()
    await refreshEntryViews()
    await session
    render()
  } catch (err) {
    await session
    render()
    notify(err.message, true)
    const retry = el('button', 'Try again', 'button secondary')
    retry.onclick = () => location.reload()
    app.prepend(retry)
  }
}
init()

// Show 10 rows of a long table; the rest scroll inside the table.
function limitRows() {
  for (const wrap of document.querySelectorAll('.table-wrap')) {
    const rows = wrap.querySelectorAll('tbody tr')
    const height = rows.length > 10 ? Math.ceil(rows[9].getBoundingClientRect().bottom - wrap.getBoundingClientRect().top + wrap.scrollTop) + 1 : 0
    const value = height > 1 ? height + 'px' : ''
    if (wrap.style.maxHeight !== value) wrap.style.maxHeight = value
  }
}
new MutationObserver(limitRows).observe(document.body, { childList: true, subtree: true })
window.addEventListener('resize', limitRows)
