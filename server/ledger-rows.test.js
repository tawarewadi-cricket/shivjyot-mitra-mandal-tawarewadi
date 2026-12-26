import test from 'node:test'
import assert from 'node:assert/strict'
import { ledgerRows } from '../public/ledger-rows.js'
import { parseList } from '../public/ocr.js'

test('pairs slanted ledger rows with right-hand amounts', () => {
  const lines = ['level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
    '1\t1\t0\t0\t0\t0\t0\t0\t1000\t900\t-1\t']
  for (let i = 1; i <= 3; i++) {
    const y = 100 + i * 70
    for (const [n, x, text] of [[1, 100, 'Item' + i], [2, 400, 'detail'], [3, 850, String(i * 100)]]) {
      lines.push(['5', 1, 1, 1, i, n, x, y - Math.round(x * 0.08), 50, 20, 90, text].join('\t'))
    }
  }
  const result = ledgerRows(lines.join('\n'))
  assert.deepEqual(parseList(result), [1, 2, 3].map(i => ({ name: 'Item' + i + ' detail', amount: String(i * 100) })))
})

test('does not infer pairs without a usable amount column', () => {
  assert.equal(ledgerRows(''), null)
})
