import test from 'node:test'
import assert from 'node:assert/strict'
import { ownMoveUpdate } from './own-expenses.js'

const entry = { category: 'own_expense', name: 'Mohan', description: 'Bought a banner personally' }
test('reimbursement moves the same entry and preserves the reasons', () => {
  const update = ownMoveUpdate(entry, { category: 'expense', reason: 'Paid back from the fund', reimbursed: true })
  assert.equal(update.category, 'expense')
  assert.match(update.description, /Reimbursed Mohan/)
  assert.match(update.description, /Bought a banner personally/)
  assert.match(update.description, /Paid back from the fund/)
  assert.equal(entry.category, 'own_expense')
})
test('contribution requires a reason and reimbursement requires confirmation', () => {
  assert.equal(ownMoveUpdate(entry, { category: 'collection', reason: 'Donated' }).category, 'collection')
  assert.throws(() => ownMoveUpdate(entry, { category: 'collection', reason: ' ' }))
  assert.throws(() => ownMoveUpdate(entry, { category: 'expense', reason: 'Paid' }))
  assert.throws(() => ownMoveUpdate({ ...entry, category: 'expense' }, { category: 'collection', reason: 'Again' }))
})
