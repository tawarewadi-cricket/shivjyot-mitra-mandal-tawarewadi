export function entryEditFields(input) {
  const invalid = message => { throw Object.assign(new Error(message), { status: 400 }) }
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 100) invalid('Name must be 1–100 characters.')
  const fields = { name: input.name.trim() }
  if ('amount' in input) {
    const amount = String(input.amount ?? '')
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) invalid('Enter a positive amount with at most two decimals.')
    fields.amount = amount
  }
  if ('date' in input) {
    const date = typeof input.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? new Date(input.date + 'T00:00:00Z') : null
    if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input.date) invalid('Enter a valid date.')
    fields.entry_date = input.date
  }
  if ('description' in input) {
    if (input.description != null && (typeof input.description !== 'string' || input.description.length > 2000)) invalid('Description is too long.')
    fields.description = input.description?.trim() || null
  }
  return fields
}
