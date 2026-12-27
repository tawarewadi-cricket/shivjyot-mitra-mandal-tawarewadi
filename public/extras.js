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

// Camera buttons next to every photo/video file input
async function shrink(file) {
  if (!file.type.startsWith('image/') || file.size <= 1.8 * 1024 * 1024) return file
  const image = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = image.width * scale; canvas.height = image.height * scale
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  return new File([blob], 'camera.jpg', { type: 'image/jpeg' })
}
function capture(input, accept) {
  const camera = document.createElement('input')
  camera.type = 'file'; camera.accept = accept; camera.setAttribute('capture', 'environment')
  camera.onchange = async () => {
    if (!camera.files[0]) return
    const transfer = new DataTransfer()
    transfer.items.add(await shrink(camera.files[0]))
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  camera.click()
}
function addCameraButtons() {
  for (const input of document.querySelectorAll('input[type=file]:not([data-camera])')) {
    input.dataset.camera = '1'
    const bar = document.createElement('div')
    bar.className = 'row'
    const options = [['📷 Take photo', 'image/*']]
    if (input.accept.includes('video')) options.push(['🎥 Record video', 'video/*'])
    for (const [text, accept] of options) {
      const button = document.createElement('button')
      button.type = 'button'; button.className = 'button secondary'; button.textContent = text
      button.onclick = () => capture(input, accept)
      bar.append(button)
    }
    ;(input.closest('label') || input).after(bar)
  }
}
new MutationObserver(addCameraButtons).observe(document.body, { childList: true, subtree: true })
