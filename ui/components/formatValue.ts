type Values = Record<string, string | boolean | null>

export function formatValue(locale: string, lookups: Record<string, Values[]>) {
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'GBP' })
  const digits = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 })
  const dates = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
  return function format(field: { id: string; type: string; list: string | null }, row: Values) {
    const raw = row[field.id]
    if (raw == null) return '—'
    const text = String(raw)
    switch (field.type) {
      case 'lookup': return String(lookups[field.list ?? '']?.find(item => item.id === raw)?.name ?? raw)
      case 'decimal': {
        // Keep the whole part exact even above Number.MAX_SAFE_INTEGER.
        const [whole, cents = ''] = text.split('.')
        const integer = whole === '-0' ? -0 : BigInt(whole!)
        return money.formatToParts(integer).map(part => part.type === 'fraction'
          ? digits.format(Number(cents.padEnd(2, '0'))) : part.value).join('')
      }
      case 'boolean': return raw ? 'Yes' : 'No'
      case 'date': return dates.format(new Date(text))
      case 'instant': return new Date(text).toLocaleString(locale, { timeZone: 'UTC' }) + ' UTC'
      default: return text
    }
  }
}
