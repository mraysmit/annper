import { z } from 'zod'
import { activityHeaders } from './index'
import { clearRepresentations, conditionalRead, setReadScope } from './representations'
import type { components } from '../target/generated/annper'

const text = z.string()
const list = z.array(text)
const field = z.object({
  id: text, label: text, type: z.enum(['key', 'code', 'lookup', 'text', 'date', 'decimal', 'integer', 'instant', 'boolean', 'email']),
  list: text.nullable(), required: z.boolean(), generated: z.boolean(), maxLength: z.number().int(),
})
const screen = z.object({ id: text, title: text, type: text, fields: z.array(field), criteria: list })
const layout = z.object({
  screens: z.array(screen), codes: z.record(text, list), lookups: z.record(text, text),
})
const row = z.record(text, z.union([text, z.boolean(), z.null()]))
const page = z.object({ rows: z.array(row), next: text.nullable() })
const result = z.object({
  operation: z.guid(), outcome: z.enum(['COMMITTED', 'REJECTED', 'CONFLICT', 'FAILED', 'UNKNOWN']),
  rows: z.array(z.object({ id: text, version: text })),
})
const review = z.object({ area: text, reviewer: text, reason: text })
const state = z.object({
  canPreview: z.boolean().default(false),
  impact: z.object({ addedUsers: z.number().int().nonnegative(), removedUsers: z.number().int().nonnegative(),
    changedUsers: z.number().int().nonnegative() }).nullish(),
  scheduledAt: z.iso.datetime().nullish(),
  subject: text, roles: list, revision: text, published: text.nullable(), template: text.nullable(),
  grants: z.array(z.object({ subject: text, role: text, proposer: text, approver: text.nullable(),
    grantId: text.min(1), proposalReason: text })),
  draft: z.object({
    generation: text, content: text, digest: text, areas: list, contributors: list, reviews: z.array(review),
  }).nullable(),
  versions: z.array(z.object({ number: z.number(), digest: text, state: text })),
  history: z.array(z.object({ actor: text, time: text, action: text, detail: text, reason: text })),
})
export type Layout = z.infer<typeof layout>
export type Screen = z.infer<typeof screen>
export type Row = z.infer<typeof row>
export type Studio = z.infer<typeof state>
export type StudioCommand = components['schemas']['Command']
export type Batch = components['schemas']['Batch']

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

async function request<T>(path: string, schema: z.ZodType<T>, body?: object, headers: Record<string, string> = {},
  method = body ? 'POST' : 'GET', read?: ReturnType<typeof conditionalRead>) {
  const response = await fetch(new URL('/api/v1/' + path, location.origin), {
    method, mode: 'same-origin', credentials: 'same-origin', cache: 'no-store',
    referrerPolicy: 'origin', redirect: 'error',
    headers: { ...headers, ...read?.headers, ...activityHeaders(),
      ...(method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Annper-CSRF': 'change' }) },
    body: body && JSON.stringify(body),
  })
  if (response.status === 401 || response.status === 403) setReadScope()
  if (response.status === 409) clearRepresentations()
  const id = z.guid().parse(response.headers.get('X-Correlation-ID'))
  const tag = response.headers.get('ETag')
  if (response.status === 304 && read) return schema.parse(read.read(tag))
  const data: unknown = await response.json()
  if (!response.ok) {
    const problem = z.object({ status: z.literal(response.status), correlationId: z.literal(id),
      detail: text, issues: z.array(z.object({ path: text })) }).parse(data)
    throw new RequestError(response.status, [problem.detail, problem.issues[0]?.path, 'Reference ' + id].filter(Boolean).join(' '))
  }
  const parsed = schema.parse(data)
  read?.store(tag, data)
  return parsed
}

function readHub<T>(path: string, schema: z.ZodType<T>, refresh: boolean) {
  return request(refresh ? path + '&refresh=true' : path, schema, undefined, {}, 'GET', conditionalRead(path, refresh))
}

export const studio = (cmd?: StudioCommand) => request('studio', state, cmd)
export type PreviewTarget = { revision: string; generation: string; digest: string }
export async function previewDraft(target: PreviewTarget, screen: string, role: 'reader' | 'editor') {
  const schema = z.strictObject({
    candidate: z.strictObject({ revision: z.literal(target.revision), generation: z.literal(target.generation),
      digest: z.literal(target.digest), screen: z.literal(screen), role: z.literal(role) }),
    active: z.boolean(), fields: z.array(field).max(11), options: list, rows: z.array(row).max(2),
  })
  const result = await request('studio/preview', schema, { ...target, screen, role })
  const allowed = new Set(result.fields.map(item => item.id))
  if (screen === 'inventory') for (const key of ['id','product','region']) allowed.add(key)
  if (screen === 'regions') for (const key of ['parentId','region']) allowed.add(key)
  if (screen === 'sales' || screen === 'associations') for (const key of ['id','region']) allowed.add(key)
  for (const sample of result.rows) {
    if (Object.keys(sample).some(key => key !== 'version' && !allowed.has(key))) throw new Error('Unexpected preview field')
    for (const item of result.fields) {
      const value = sample[item.id]
      if (value == null || (item.type === 'decimal' && !/^-?\d+\.\d{2}$/.test(String(value))) ||
        (item.type === 'date' && !z.iso.date().safeParse(value).success)) throw new Error('Invalid sample')
    }
  }
  return result
}
const diagnostics = z.strictObject({
  provider: text, more: z.boolean(),
  saves: z.array(z.strictObject({
    operation: z.guid(), subjectRef: text.regex(/^[a-f0-9]{24}$/), dataset: z.enum(['orders', 'customers', 'inventory', 'associations']),
    version: z.number().int().positive(), acceptedAt: z.iso.datetime(), durationMs: text.regex(/^\d+$/).nullable(),
    outcome: z.enum(['IN_PROGRESS', 'UNKNOWN', 'COMMITTED', 'REJECTED', 'FAILED', 'CONFLICT']),
    checks: z.number().int().nonnegative(), delivered: z.boolean(),
    delivery: z.enum(['ATTENTION','PENDING','DELIVERED','NONE']).optional(),
  })).max(20),
})
export const diagnoseSave = (correlationId: string) =>
  request('studio/diagnostics', diagnostics, { correlationId: z.guid().parse(correlationId) })
const preference = z.object({
  revision: text.regex(/^(0|[1-9]\d*)$/), stale: z.boolean(),
  filters: z.strictObject({
    status: text.nullish(), search: text.nullish(), customer: text.nullish(), region: text.nullish(),
    from: text.nullish(), hideCancelled: z.literal('true').nullish(),
  }).nullable(),
})
const filterPath = 'preferences/filters/ops.daily.orders?'
export const readFilters = (definitionVersion: string) =>
  request(filterPath + new URLSearchParams({ definitionVersion }), preference)
export const saveFilters = (definitionVersion: string, revision: string, filters?: Record<string, string>) =>
  request(filterPath + new URLSearchParams({ definitionVersion, revision }), preference, filters, {}, filters ? 'PUT' : 'DELETE')

const messages = z.array(z.strictObject({
  id: z.guid(), text, type: z.enum(['notification', 'dialogNotice']), priority: z.number().int(),
})).max(50)
export type Notice = z.infer<typeof messages>[number]
export const inbox = (definitionVersion: string) =>
  request('messages?' + new URLSearchParams({ definitionVersion }), messages)
export const acknowledge = (definitionVersion: string, id: string) =>
  request('messages/' + z.guid().parse(id) + '/acknowledgement?' + new URLSearchParams({ definitionVersion }),
    z.object({ id: z.literal(id) }), {}, {}, 'POST')
export const getLayout = (definitionVersion: string, refresh = false) =>
  readHub('hub/layout?' + new URLSearchParams({ definitionVersion }), layout, refresh)
export async function saveRows(dataset: string, batch: Batch, reference: string = crypto.randomUUID()) {
  clearRepresentations()
  try {
    return await request('hub/' + encodeURIComponent(dataset) + '/changes', result, batch, { 'X-Correlation-ID': reference })
  } finally {
    clearRepresentations()
  }
}

const statuses = z.array(z.object({
  delivery: z.enum(['PENDING', 'DELIVERED', 'ATTENTION', 'NONE']).optional(),
  operation: z.guid(), dataset: z.enum(['orders', 'customers', 'inventory', 'associations']), acceptedAt: z.iso.datetime(),
  outcome: z.enum(['COMMITTED', 'REJECTED', 'CONFLICT', 'FAILED', 'IN_PROGRESS', 'UNKNOWN']),
}).strict()).max(20)
export type SaveStatus = z.infer<typeof statuses>[number]
export const recentOperations = () => request('hub/operations', statuses)
const count = text.regex(/^(0|[1-9]\d{0,18})$/).refine(value => BigInt(value) < 2n ** 63n)
const stock = z.strictObject({
  id: text.regex(/^I[1-9]\d*$/), version: text.regex(/^[1-9]\d*$/), product: text.regex(/^P[1-9]\d*$/),
  region: z.enum(['EU','UK']), warehouse: text.min(1), onHand: count, available: count, reserved: count,
  reorderAt: count, status: z.enum(['Healthy','Reorder']),
})
export type Stock = z.infer<typeof stock>

const scoped = { region: z.enum(['EU','UK']), version: text.regex(/^[1-9]\d*$/) }
const regionNode = z.strictObject({ ...scoped, id: text.regex(/^R[1-9]\d*$/), parentId: text.regex(/^(R[1-9]\d*)?$/),
  name: text.min(1), type: text, status: text, owner: text, parent: text, childCount: count })
export type RegionNode = z.infer<typeof regionNode>
export async function regionRows(version: string, id?: string, refresh = false) {
  const data = z.array(regionNode).parse(await rows('regions', version, id ? { id } : {}, refresh))
  if (id && (data.length !== 1 || data[0]?.id !== id)) throw new Error('Unexpected region detail')
  const seen = new Set<string>()
  for (const item of data) {
    if (seen.has(item.id) || item.region !== data[0]?.region || (!id && item.parentId && !seen.has(item.parentId)))
      throw new Error('Invalid regional hierarchy')
    seen.add(item.id)
  }
  return data
}

const money = text.regex(/^(0|[1-9]\d{0,11})\.\d{2}$/)
const sale = z.strictObject({ ...scoped, id: text.regex(/^S[1-9]\d*$/), month: text.regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  actual: money, target: money })
export type Sale = z.infer<typeof sale>
export async function salesRows(version: string, refresh = false) {
  const data = z.array(sale).parse(await rows('sales', version, {}, refresh))
  if (new Set(data.map(item => item.month)).size !== data.length || data.some(item => item.region !== data[0]?.region))
    throw new Error('Unexpected sales data')
  return data.sort((a,b) => a.month.localeCompare(b.month))
}

const association = z.strictObject({ ...scoped, id: text, product: text.regex(/^P[1-9]\d*$/),
  customer: text.regex(/^C[1-9]\d*$/), linked: z.boolean() })
export type Association = z.infer<typeof association>
export async function customerProducts(version: string, customer: string) {
  const data = z.array(association).parse(await rows('associations',version,{ customer }))
  if (new Set(data.map(item => item.id)).size !== data.length || data.some(item =>
    item.customer !== customer || item.id !== 'A' + customer.slice(1) + '.' + item.product.slice(1)))
    throw new Error('Unexpected product associations')
  return data
}
export async function stockRows(version: string, product: string) {
  const records = z.array(stock).parse(await rows('inventory', version, { product }))
  if (records.some(row => row.product !== product) || new Set(records.map(row => row.id)).size !== records.length)
    throw new Error('Unexpected inventory response')
  return records
}
export async function checkSave(dataset: string, batch: Batch) {
  const key = z.guid().parse(batch.key)
  const matches = await request('hub/operations?' + new URLSearchParams({ dataset }), statuses,
    undefined, { 'X-Annper-Request-Key': key })
  const status = matches[0]
  if (matches.length !== 1 || status?.dataset !== dataset) throw new Error('Unconfirmed save')
  return { ...status, rows: [] }
}
export async function lookupRows(dataset: string, version: string, refresh = false): Promise<Row[]> {
  const labels = z.strictObject({ id: text, name: text })
  const schema = dataset === 'customers' ? labels.extend({ active: z.boolean() }) : labels
  return z.array(schema).parse(await rows(dataset, version, { lookup: 'true' }, refresh))
}

export async function rows(dataset: string, definitionVersion: string, filters: Record<string, string> = {}, refresh = false) {
  const params = new URLSearchParams({ ...filters, definitionVersion })
  const records: Row[] = []
  const seen = new Set<string>()
  for (;;) {
    const answer = await readHub('hub/' + encodeURIComponent(dataset) + '/rows?' + params, page, refresh)
    records.push(...answer.rows)
    if (!answer.next) return records
    if (seen.has(answer.next)) throw new Error('Invalid page cursor')
    seen.add(answer.next)
    params.set('after', answer.next)
  }
}
