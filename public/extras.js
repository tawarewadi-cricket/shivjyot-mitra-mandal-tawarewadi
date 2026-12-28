const SHEETS = [['collection', 'Collections'], ['expense', 'Expenses'], ['own_expense', 'Own Expenses']]
function loadXlsx() {
  if (window.XLSX) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
    script.onload = resolve
    script.onerror = () => { script.remove(); reject(new Error('load')) }
    document.head.append(script)
  })
}
async function download(folder, entries, parts) {
  try { await loadXlsx() } catch { return window.alert('Excel download failed. Check your internet connection.') }
  const book = XLSX.utils.book_new()
  for (const [category, title] of parts) {
    const rows = entries.filter(e => e.category === category)
    const data = [['Date', 'Name', 'Amount', 'Description', 'Photo'],
      ...rows.map(e => [e.entry_date, e.name, Number(e.amount), e.description || '', e.photo_url || '']),
      ['', 'Total', rows.reduce((sum, e) => sum + Number(e.amount), 0)]]
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(data), title)
  }
  const label = parts.length > 1 ? 'Combined' : parts[0][1]
  XLSX.writeFile(book, folder.replace(/[\\/:*?"<>|]/g, '-') + ' - ' + label + '.xlsx')
}
export function exportBar(folder, entries) {
  const bar = document.createElement('div')
  bar.className = 'row'
  for (const parts of [...SHEETS.map(sheet => [sheet]), SHEETS]) {
    const button = document.createElement('button')
    button.type = 'button'; button.className = 'button secondary'
    button.textContent = 'Excel: ' + (parts.length > 1 ? 'Combined' : parts[0][1])
    button.onclick = () => download(folder, entries, parts)
    bar.append(button)
  }
  return bar
}

// Show/hide eye button for every password box
function addEyes() {
  for (const input of document.querySelectorAll('input[type=password]:not([data-eye])')) {
    input.dataset.eye = '1'
    const wrap = document.createElement('span')
    wrap.className = 'eye-wrap'
    input.before(wrap)
    const button = document.createElement('button')
    button.type = 'button'; button.textContent = '👁'
    const update = () => {
      const shown = input.type === 'text'
      button.setAttribute('aria-label', shown ? 'Hide' : 'Show')
      button.setAttribute('aria-pressed', String(shown))
    }
    button.onclick = () => { input.type = input.type === 'password' ? 'text' : 'password'; update() }
    update()
    wrap.append(input, button)
  }
}
async function addHistory() {
  const anchor = document.querySelector('#purge-folder')?.closest('section, .panel')
  if (!anchor || document.querySelector('#delete-history')) return
  const box = document.createElement('section')
  box.id = 'delete-history'; box.className = 'panel'
  const add = (parent, tag, text) => { const node = document.createElement(tag); node.textContent = text || ''; parent.append(node); return node }
  add(box, 'h2', 'Delete history')
  anchor.before(box)
  try {
    const response = await fetch('/api/index?resource=history')
    if (!response.ok) throw new Error()
    const { items = [] } = await response.json()
    if (!items.length) add(box, 'p', 'No deleted entries.')
    for (const item of items) {
      const row = add(box, 'div'); row.className = 'row'
      const entry = item.data
      add(row, 'p', entry.name + ' · ₹' + entry.amount + ' · ' + entry.category.replace('_', ' ') + ' · ' + entry.entry_date +
        ' — deleted by ' + item.deleted_by + ', ' + new Date(item.deleted_at).toLocaleString('en-IN'))
      const button = add(row, 'button', 'Recover'); button.type = 'button'; button.className = 'button secondary'
      button.onclick = async () => {
        button.disabled = true
        const result = await fetch('/api/index?resource=recover-entry', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id }) })
        if (result.ok) return location.reload()
        button.disabled = false
        window.alert((await result.json().catch(() => ({}))).error || 'Recover failed.')
      }
    }
  } catch { add(box, 'p', 'History could not be loaded.') }
}
new MutationObserver(addHistory).observe(document.body, { childList: true, subtree: true })
new MutationObserver(addEyes).observe(document.body, { childList: true, subtree: true })
