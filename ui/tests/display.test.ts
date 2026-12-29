import { expect, test } from 'vitest'
import { displayFormat } from '../workspace/display'
import type { Screen } from '../client/hub'

type Field = Screen['fields'][number]
const field = (type: Field['type']): Field => ({
  id: 'value', type, label: 'Value', list: null, generated: false, required: true, maxLength: 0,
})

test('exact GBP amounts and UTC dates follow the application locale', () => {
  const amount = field('decimal')
  const first = { value: '9134567891234567.01' }
  const second = { value: '9134567891234567.02' }
  const uk = displayFormat('en-GB', {})
  const german = displayFormat('de-DE', {})
  expect(uk.format(amount, first)).toBe('£9,134,567,891,234,567.01')
  expect(uk.format(amount, {value:'-0.05'})).toBe('-£0.05')
  expect(german.format(amount, second)).toBe('9.134.567.891.234.567,02\u00a0£')
  expect(uk.order([second, first], false, { field: amount, descending: false })).toEqual([first, second])
  expect(german.format(field('date'), {value:'2026-10-01'})).toBe('01.10.2026')
  expect(uk.format(field('instant'), {value:'2026-10-01T00:15:00+02:00'})).toBe('30/09/2026, 22:15:00 UTC')
  expect(uk.format(field('boolean'), { value:false })).toBe('No')
  expect(uk.format(amount, {value:null})).toBe('—')
})

test('keys sort numerically and lookups sort by displayed caption without mutating the result', () => {
  const view = displayFormat('en-GB', { names:[{ id:'C2',name:'Zulu' },{ id:'C10',name:'Alpha' }] })
  const rows = [{value:'C10'}, {value:'C2'}]
  const ascending = (key: Field) => ({ field:key, descending:false })
  expect(view.order(rows, false, ascending(field('key')))[0]?.value).toBe('C2')
  expect(view.order(rows, false, ascending({...field('lookup'), list:'names'}))[0]?.value).toBe('C10')
  expect(view.order([{value:null},...rows],false,ascending(field('text')))[2]?.value).toBeNull()
  expect(rows[0]?.value).toBe('C10')
  const dates = [{value:'2026-12-01'},{value:'2026-01-02'}]
  for (const type of ['date','instant'] as const) expect(view.order(dates,false,ascending(field(type)))[0]).toBe(dates[1])
})
