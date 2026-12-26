// Pair a right-hand amount column with text on the same visual row.
// Return null when the layout is too uncertain to use.
export function ledgerRows(tsv) {
  if (!tsv) return null
  const lines = tsv.trim().split(/\r?\n/).slice(1)
  let width = 0
  const words = []
  for (const line of lines) {
    const c = line.split('\t')
    if (c.length < 12) continue
    if (c[0] === '1') width = Math.max(width, Number(c[8]))
    if (c[0] !== '5' || !c[11].trim()) continue
    const [x, y, w, h] = c.slice(6, 10).map(Number)
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue
    words.push({ x, y, w, h, cx: x + w / 2, cy: y + h / 2,
      line: c.slice(1, 5).join(':'), text: c.slice(11).join(' ').trim() })
  }
  if (!width || words.length < 4) return null
  const median = a => { const s = [...a].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }
  const groups = new Map()
  for (const w of words) {
    if (!groups.has(w.line)) groups.set(w.line, [])
    groups.get(w.line).push(w)
  }
  const slopes = []
  for (const group of groups.values()) {
    const sorted = group.sort((a, b) => a.cx - b.cx)
    const first = sorted[0], last = sorted.at(-1)
    const dx = last.cx - first.cx
    if (dx < width * 0.18) continue
    const slope = (last.cy - first.cy) / dx
    if (Math.abs(slope) <= 0.25) slopes.push(slope)
  }
  const slope = slopes.length >= 3 ? median(slopes) : 0
  for (const w of words) w.rowY = w.cy - slope * (w.cx - width / 2)
  const digits = s => s.replace(/[\u0966-\u096f]/g, d => String(d.charCodeAt(0) - 0x966))
  const amounts = words.filter(w => w.cx >= width * 0.70 && /^\d[\d,]*(?:\.\d{1,2})?(?:\/-)?$/.test(digits(w.text)))
  if (amounts.length < 2) return null
  const height = median(words.map(w => w.h))
  const used = new Set(), rows = []
  for (const amount of amounts.sort((a, b) => a.rowY - b.rowY)) {
    const names = words.filter(w => w.cx < width * 0.70 && !used.has(w) && Math.abs(w.rowY - amount.rowY) <= height * 0.65)
      .sort((a, b) => a.x - b.x)
    const name = names.map(w => w.text).join(' ').replace(/^\s*[\d\u0966-\u096f]{1,3}[.)]?\s+/, '').replace(/[\s|:–—-]+$/, '').trim()
    if (!/\p{L}/u.test(name)) continue
    names.forEach(w => used.add(w))
    rows.push(`${name} | ${digits(amount.text).replace(/\/-$/, '')}`)
  }
  return rows.length >= 2 && rows.length === amounts.length ? rows.join('\n') : null
}
