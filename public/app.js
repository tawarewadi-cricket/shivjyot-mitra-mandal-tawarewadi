const app = document.querySelector('#app')
const state = {
  folders: [], folder: '', entries: [], signedIn: false, checked: false,
  category: 'collection', message: '', error: false, busy: false,
  draft: { names: '', amounts: [], date: today(), description: '', photo: '' }
}
let entryRequest = 0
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
async function api(resource, data, query = {}) {
  const params = new URLSearchParams({ resource, ...query })
  const response = await fetch('/api/index?' + params, data === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Request failed. Please try again.')
  return result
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
  document.querySelector('#home-nav').classList.toggle('active', !isAdmin())
  document.querySelector('#admin-nav').classList.toggle('active', isAdmin())
}
async function loadFolders() {
  const { folders } = await api('folders')
  state.folders = folders
  if (!folders.some(f => f.id === state.folder)) state.folder = folders[0]?.id || ''
}
async function loadEntries() {
  const seq = ++entryRequest
  const folder = state.folder
  state.entries = []
  if (!folder) return
  const { entries } = await api('entries', undefined, { folder })
  if (seq === entryRequest && folder === state.folder) state.entries = entries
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

function renderTables(target) {
  target.replaceChildren()
  if (!state.folder) {
    target.append(el('p', 'No folder created yet.', 'empty'))
    return
  }
  const grid = el('div', null, 'tables')
  for (const [category, title] of [['collection', 'Collections'], ['expense', 'Expenses']]) {
    const entries = state.entries.filter(e => e.category === category)
    const panel = el('section', null, 'panel')
    const head = el('div', null, 'section-head')
    const heading = el('div')
    heading.append(el('span', category === 'collection' ? 'Money received' : 'Money spent', 'pill ' + category), el('h2', title))
    head.append(heading, el('strong', currency.format(entries.reduce((sum, e) => sum + Number(e.amount), 0)), 'amount'))
    panel.append(head)
    if (!entries.length) {
      panel.append(el('p', 'No ' + title.toLowerCase() + ' entries yet.', 'empty'))
      grid.append(panel)
      continue
    }
    const wrap = el('div', null, 'table-wrap')
    const table = el('table')
    const thead = el('thead'), tr = el('tr')
    for (const label of ['Name', 'Amount', 'Date', 'Description', 'Photo']) tr.append(el('th', label))
    thead.append(tr)
    const tbody = el('tbody')
    for (const entry of entries) {
      const row = el('tr')
      row.append(el('td', entry.name), el('td', currency.format(Number(entry.amount)), 'amount'),
        el('td', dateLabel(entry.entry_date)), el('td', entry.description || '—'))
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
      tbody.append(row)
    }
    table.append(thead, tbody)
    wrap.append(table)
    panel.append(wrap)
    grid.append(panel)
  }
  target.append(grid)
}
function renderHome() {
  app.innerHTML = `
    <section class="hero">
      <div class="eyebrow">Tournament accounts</div>
      <h1>Shivjyot Mitra Mandal Tawarewadi</h1>
      <p>View tournament collections and expenses by folder.</p>
    </section>
    <section class="section">
      <div class="section-head"><h2>Folders</h2></div>
      <div id="folders" class="folder-grid"></div>
    </section>
    <section class="section" id="tables"></section>`
  const folders = app.querySelector('#folders')
  if (!state.folders.length) folders.append(el('p', 'No folders yet. Admin can create one.', 'muted'))
  for (const folder of state.folders) {
    const button = el('button', null, 'folder' + (folder.id === state.folder ? ' selected' : ''))
    button.type = 'button'
    button.setAttribute('aria-pressed', String(folder.id === state.folder))
    const icon = el('span', null, 'folder-icon')
    icon.innerHTML = folderIcon
    button.append(icon, el('strong', folder.name))
    button.onclick = async () => {
      state.folder = folder.id
      state.entries = []
      render()
      try { await loadEntries(); if (!isAdmin()) render() }
      catch (err) { notify(err.message, true) }
    }
    folders.append(button)
  }
  renderTables(app.querySelector('#tables'))
}
function renderLogin() {
  app.innerHTML = `
    <section class="panel login">
      <div class="eyebrow" style="color:#855715">Management</div>
      <h1>Admin login</h1>
      <form id="login-form">
        <label>Admin name<input name="name" autocomplete="username" required maxlength="100"></label>
        <label>Secret code<input name="code" type="password" autocomplete="off" required maxlength="128"></label>
        <label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="1024"></label>
        <button class="button" type="submit">Sign in</button>
      </form>
    </section>`
  app.querySelector('form').onsubmit = async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    const button = form.querySelector('button')
    button.disabled = true
    try {
      await api('login', values)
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
  const list = names()
  list.forEach((name, index) => {
    const row = el('label', null, 'entry-row')
    const label = el('span', name)
    const input = el('input')
    input.type = 'number'; input.min = '0.01'; input.max = '9999999999.99'; input.step = '0.01'
    input.required = true
    input.value = state.draft.amounts[index] || ''
    input.setAttribute('aria-label', 'Amount for ' + name)
    input.oninput = () => { state.draft.amounts[index] = input.value }
    row.append(label, input)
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
function renderAdmin() {
  app.innerHTML = `
    <section class="section-head">
      <div><h1>Admin dashboard</h1><p class="muted">Manage folders and account entries.</p></div>
      <button class="button secondary" id="logout" type="button">Sign out</button>
    </section>
    <div class="admin-grid">
      <section class="panel">
        <h2>Create folder</h2>
        <form id="folder-form" class="row">
          <label>Folder name<input name="name" maxlength="100" required placeholder="e.g. Tournament 2026"></label>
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
          </div>
          <label>Names or expense items
            <textarea id="names" maxlength="11000" placeholder="Enter one name or item per line" required></textarea>
          </label>
          <p class="hint">Enter one name per line for a single or bulk entry, up to 100. Set the amount for each line below.</p>
          <div class="row">
            <label>Common amount<input id="common-amount" type="number" min="0.01" step="0.01" placeholder="Optional"></label>
            <button type="button" class="button secondary" id="apply-amount">Apply to all</button>
          </div>
          <div class="entry-amounts" id="amounts"></div>
          <label>Description (optional, shared by all entries)
            <textarea id="description" maxlength="2000" placeholder="Add a description"></textarea>
          </label>
          <label>Photo (optional, shared by all entries)
            <input id="photo" type="file" accept="image/jpeg,image/png,image/webp">
          </label>
          <div id="photo-preview"></div>
          <button class="button gold" id="save-entry" type="submit">Save entries</button>
        </form>
      </section>
      <section class="section"><div class="section-head"><h2>Saved entries</h2></div><div id="admin-tables"></div></section>
    </div>`
  const select = app.querySelector('#folder-select')
  if (!state.folders.length) select.append(new Option('Create a folder first', ''))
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
  app.querySelectorAll('[data-category]').forEach(button => {
    button.classList.toggle('active', button.dataset.category === state.category)
    button.onclick = () => {
      state.category = button.dataset.category
      app.querySelectorAll('[data-category]').forEach(b => b.classList.toggle('active', b === button))
    }
  })
  app.querySelector('#apply-amount').onclick = () => {
    const amount = app.querySelector('#common-amount')
    if (!amount.reportValidity() || !amount.value) return
    state.draft.amounts = names().map(() => amount.value)
    renderAmounts()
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
    const form = event.currentTarget, button = form.querySelector('button')
    button.disabled = true
    try {
      const { folder } = await api('folders', { name: new FormData(form).get('name') })
      await loadFolders()
      state.folder = folder.id
      await loadEntries()
      render()
      notify('Folder created.')
    } catch (err) { notify(err.message, true) }
    finally { button.disabled = false }
  }
  app.querySelector('#entry-form').onsubmit = async (event) => {
    event.preventDefault()
    if (state.busy) return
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
      await loadEntries()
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
  if (isAdmin()) {
    if (!state.checked) { app.replaceChildren(el('p', 'Checking session…', 'muted')); return }
    if (state.signedIn) renderAdmin()
    else renderLogin()
  } else renderHome()
  if (state.message) notify(state.message, state.error)
}
window.addEventListener('hashchange', () => { state.message = ''; render() })
async function init() {
  app.append(el('p', 'Loading accounts…', 'muted'))
  nav()
  const session = api('session').then(result => { state.signedIn = result.signedIn })
    .catch(() => {}).finally(() => { state.checked = true })
  try {
    await loadFolders()
    await loadEntries()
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
