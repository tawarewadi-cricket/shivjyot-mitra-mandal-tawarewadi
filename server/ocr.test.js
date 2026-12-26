import test from 'node:test'
import assert from 'node:assert/strict'
import { parseList } from '../public/ocr.js'

test('parses numbered rows, currency and Devanagari digits', () => {
  assert.deepEqual(parseList('1. Mohan Kagankar ₹ 1,000\n2. Sunil 250/-\nअमोल ५००'), [
    { name: 'Mohan Kagankar', amount: '1000' },
    { name: 'Sunil', amount: '250' },
    { name: 'अमोल', amount: '500' }
  ])
})
test('leaves unclear amounts blank and handles a following amount line', () => {
  assert.deepEqual(parseList('Name Amount\nAsha\n300\nBanner'), [
    { name: 'Asha', amount: '300' }, { name: 'Banner', amount: '' }
  ])
})
test('normalizes Gujarati, Bengali and Arabic decimal digits', () => {
  assert.deepEqual(parseList('મોહન ૫૦૦\nঅমল ২৫০\nعلي ١٠٠'), [
    { name: 'મોહન', amount: '500' }, { name: 'অমল', amount: '250' }, { name: 'علي', amount: '100' }
  ])
})
