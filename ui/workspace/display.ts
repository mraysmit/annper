import type { Row, Screen } from '../client/hub'
import { formatValue } from '../components/formatValue'

type Field = Screen['fields'][number]
type Lookups = Record<string, Row[]>
export type Sort = { field: Field; descending: boolean }

export function displayFormat(locale: string, lookups: Lookups) {
  const format = formatValue(locale, lookups)
  const collator = new Intl.Collator(locale, { numeric: true })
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
