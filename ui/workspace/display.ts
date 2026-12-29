import type { Row, Screen } from '../client/hub'

type Field = Screen['fields'][number]
type Lookups = Record<string, Row[]>
export type Sort = { field: Field; descending: boolean }

export function displayFormat(locale: string, lookups: Lookups) {
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency: 'GBP' })
  const digits = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 })
  const dates = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
  const collator = new Intl.Collator(locale, { numeric: true })
  function format(field: Field, row: Row) {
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
  function compare(field: Field, a: Row, b: Row) {
    const x = a[field.id], y = b[field.id]
    if (x == null || y == null) return Number(x == null) - Number(y == null)
    if (field.type === 'decimal') {
      const minor = (value: string) => {
        const [whole, fraction = ''] = value.split('.')
        return BigInt(whole + fraction.padEnd(2, '0'))
      }
      return Number(minor(String(x)) - minor(String(y)))
    }
    if (field.type === 'instant') return Date.parse(String(x)) - Date.parse(String(y))
    if (field.type === 'date') return String(x).localeCompare(String(y))
    return collator.compare(format(field, a), format(field, b))
  }
  function order(rows: Row[], group: boolean, sort?: Sort) {
    if (!sort && !group) return rows
    return [...rows].sort((a, b) => {
      const byGroup = group ? collator.compare(String(a.status), String(b.status)) : 0
      return byGroup || (sort ? compare(sort.field, a, b) * (sort.descending ? -1 : 1) : 0)
    })
  }
  return { format, order }
}
