import { z } from 'zod'
import type { components } from '../target/generated/annper'

const text = z.string()
const list = z.array(text)
const field = z.object({
  id: text, label: text, type: z.enum(['key', 'code', 'lookup', 'text', 'date', 'decimal', 'instant', 'boolean', 'email']),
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
  scheduledAt: z.iso.datetime().nullish(),
  subject: text, roles: list, revision: text, published: text.nullable(), template: text.nullable(),
  grants: z.array(z.object({ subject: text, role: text, proposer: text, approver: text.nullable() })),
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
  method = body ? 'POST' : 'GET') {
  const response = await fetch(new URL('/api/v1/' + path, location.origin), {
    method, mode: 'same-origin', credentials: 'same-origin', cache: 'no-store',
    referrerPolicy: 'origin', redirect: 'error',
    headers: method === 'GET' ? headers : { ...headers, 'Content-Type': 'application/json', 'X-Annper-CSRF': 'change' },
    body: body && JSON.stringify(body),
  })
  const id = z.guid().parse(response.headers.get('X-Correlation-ID'))
  const data: unknown = await response.json()
  if (!response.ok) {
    const problem = z.object({ status: z.literal(response.status), correlationId: z.literal(id),
      detail: text, issues: z.array(z.object({ path: text })) }).parse(data)
    throw new RequestError(response.status, [problem.detail, problem.issues[0]?.path, 'Reference ' + id].filter(Boolean).join(' '))
  }
  return schema.parse(data)
}

export const studio = (cmd?: StudioCommand) => request('studio', state, cmd)
const diagnostics = z.strictObject({
  provider: text, more: z.boolean(),
  saves: z.array(z.strictObject({
    operation: z.guid(), subjectRef: text.regex(/^[a-f0-9]{24}$/), dataset: z.enum(['orders', 'customers']),
    version: z.number().int().positive(), acceptedAt: z.iso.datetime(), durationMs: text.regex(/^\d+$/).nullable(),
    outcome: z.enum(['IN_PROGRESS', 'UNKNOWN', 'COMMITTED', 'REJECTED', 'FAILED', 'CONFLICT']),
    checks: z.number().int().nonnegative(), delivered: z.boolean(),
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
export const getLayout = (definitionVersion: string) =>
  request('hub/layout?' + new URLSearchParams({ definitionVersion }), layout)
export const saveRows = (dataset: string, batch: Batch, reference: string = crypto.randomUUID()) =>
  request('hub/' + encodeURIComponent(dataset) + '/changes', result, batch, { 'X-Correlation-ID': reference })

const statuses = z.array(z.object({
  delivery: z.enum(['PENDING', 'DELIVERED', 'ATTENTION', 'NONE']).optional(),
  operation: z.guid(), dataset: z.enum(['orders', 'customers']), acceptedAt: z.iso.datetime(),
  outcome: z.enum(['COMMITTED', 'REJECTED', 'CONFLICT', 'FAILED', 'IN_PROGRESS', 'UNKNOWN']),
}).strict()).max(20)
export type SaveStatus = z.infer<typeof statuses>[number]
export const recentOperations = () => request('hub/operations', statuses)
export async function checkSave(dataset: string, batch: Batch) {
  const key = z.guid().parse(batch.key)
  const matches = await request('hub/operations?' + new URLSearchParams({ dataset }), statuses,
    undefined, { 'X-Annper-Request-Key': key })
  const status = matches[0]
  if (matches.length !== 1 || status?.dataset !== dataset) throw new Error('Unconfirmed save')
  return { ...status, rows: [] }
}
export async function rows(dataset: string, definitionVersion: string, filters: Record<string, string> = {}) {
  const params = new URLSearchParams({ ...filters, definitionVersion })
  const records: Row[] = []
  const seen = new Set<string>()
  for (;;) {
    const answer = await request('hub/' + encodeURIComponent(dataset) + '/rows?' + params, page)
    records.push(...answer.rows)
    if (!answer.next) return records
    if (seen.has(answer.next)) throw new Error('Invalid page cursor')
    seen.add(answer.next)
    params.set('after', answer.next)
  }
}
