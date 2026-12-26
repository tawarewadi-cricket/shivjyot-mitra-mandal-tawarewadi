export function ownMoveUpdate(entry, input) {
  const invalid = message => { throw Object.assign(new Error(message), { status: 400 }) }
  if (!entry || entry.category !== 'own_expense') invalid('Only an own expense can be moved.')
  if (!['collection', 'expense'].includes(input.category)) invalid('Choose Collections or Expenses.')
  if (typeof input.reason !== 'string' || !input.reason.trim() || input.reason.trim().length > 500) {
    invalid('Enter a reason for the move (up to 500 characters).')
  }
  if (input.category === 'expense' && input.reimbursed !== true) invalid('Confirm that reimbursement was made.')
  const action = input.category === 'expense'
    ? 'Reimbursed ' + entry.name + ' for a personal expense.'
    : 'Recorded as a contribution from ' + entry.name + '.'
  const description = [action, 'Original reason: ' + (entry.description || ''), 'Move reason: ' + input.reason.trim()].join('\n')
  if (description.length > 2000) invalid('The combined description is too long.')
  return { category: input.category, description }
}
