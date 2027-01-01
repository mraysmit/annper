import { z } from 'zod'
import { setReadScope } from './representations.ts'
import type { paths } from '../target/generated/annper'

const path = '/api/v1/values/validate'
type Validate = paths[typeof path]['post']
export type Values = Validate['requestBody']['content']['application/json']
export type Problem = Validate['responses']['default']['content']['application/problem+json']
type Validated = Validate['responses'][200]['content']['application/json']
const sessionPath = '/api/v1/session'
export type Session = paths[typeof sessionPath]['get']['responses'][200]['content']['application/json']

let lastInput: number | undefined

/** Record input in this window only. Polls, focus changes and messages from other windows are passive. */
export function watchActivity() {
  const events = ['keydown', 'pointerdown', 'wheel']
  function input(event: Event) {
    if (event.isTrusted && !document.hidden && !(event instanceof KeyboardEvent && event.repeat)) {
      lastInput = performance.now()
    }
  }
  for (const type of events) window.addEventListener(type, input, { capture: true, passive: true })
  return () => {
    lastInput = undefined
    setReadScope()
    for (const type of events) window.removeEventListener(type, input, true)
  }
}

/** Attach a gesture once, to the next request within one polling interval. */
export function activityHeaders(): Record<string, string> {
  const input = lastInput
  lastInput = undefined
  return input !== undefined && performance.now() - input <= 30000 ? { 'X-Annper-Activity': 'input' } : {}
}

const sessionSchema = z.strictObject({
  subject: z.string().min(1).max(255),
  locale: z.string().min(1).refine(locale => {
    try { return Intl.NumberFormat.supportedLocalesOf([locale]).length === 1 }
    catch { return false }
  }),
  applications: z.array(z.strictObject({
    id: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),
    definitionVersion: z.string().regex(/^[0-9a-f]{64}$/),
    revision: z.string().regex(/^[1-9][0-9]*$/),
    screens: z.array(z.strictObject({
      id: z.string().min(1),
      options: z.array(z.string().min(1)).min(1),
    })),
  })).min(1),
}) satisfies z.ZodType<Session>

const integer = z.string().max(20).regex(/^(0|-?[1-9][0-9]*)$/).refine(value => {
  if (!/^-?[0-9]{1,19}$/.test(value)) return false
  const n = BigInt(value)
  return n >= -(2n ** 63n) && n < 2n ** 63n
})

const valuesSchema = z.strictObject({
  decimal: z.string().max(128).regex(/^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/).nullish(),
  integer: integer.nullish(),
  date: z.iso.date().nullish(),
  instant: z.iso.datetime().regex(/T\d\d:\d\d:\d\d(\.\d{1,9})?Z$/).nullish(),
  text: z.string().nullish(),
  flag: z.boolean().nullish(),
}).refine(value => Object.keys(value).length > 0) satisfies z.ZodType<Validated>

const problemSchema = z.object({
  type: z.string(),
  status: z.number().int(),
  code: z.string(),
  title: z.string(),
  detail: z.string(),
  correlationId: z.guid(),
  retryable: z.boolean(),
  outcome: z.enum(['rejected', 'conflict', 'failed', 'unknown']),
  issues: z.array(z.object({ path: z.string(), code: z.string(), message: z.string() })),
}) satisfies z.ZodType<Problem>

type Reply<T> =
  | ({ ok: true; correlationId: string } & T)
  | { ok: false; correlationId: string; problem: Problem }
export type Validation = Reply<{ values: Validated }>
export type SessionResult = Reply<{ session: Session }>

/** Reject malformed replies before they can reach either application. */
async function readReply<T extends object>(response: Response, parse: (body: unknown) => T): Promise<Reply<T>> {
  const correlationId = z.guid().parse(response.headers.get('X-Correlation-ID'))
  const media = response.headers.get('Content-Type')?.split(';')[0]?.trim()
  if (response.status === 200 && media === 'application/json') {
    return { ok: true, correlationId, ...parse(await response.json()) }
  }
  if (response.status >= 400 && media === 'application/problem+json') {
    const problem = problemSchema.parse(await response.json())
    if (problem.status === response.status && problem.correlationId === correlationId) {
      return { ok: false, correlationId, problem }
    }
  }
  throw new Error('Inconsistent API response')
}

export function readValidation(response: Response): Promise<Validation> {
  return readReply(response, body => ({ values: valuesSchema.parse(body) }))
}

export function readSession(response: Response): Promise<SessionResult> {
  return readReply(response, body => ({ session: sessionSchema.parse(body) }))
}

/** Display options only. The browser cannot select a subject or provide grants. */
export async function getSession(): Promise<SessionResult> {
  try {
    const result = await readSession(await fetch(new URL(sessionPath, location.origin), {
      headers: { Accept: 'application/json, application/problem+json', ...activityHeaders() },
      mode: 'same-origin',
      referrerPolicy: 'origin',
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
    }))
    setReadScope(result.ok ? JSON.stringify(result.session) : undefined)
    return result
  } catch (error) {
    setReadScope()
    throw error
  }
}

/** This check has no business side effects. Preserve decimal scale and calendar dates exactly as entered. */
export async function validateValues(values: Values): Promise<Validation> {
  const response = await fetch(new URL(path, location.origin), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, application/problem+json' },
    body: JSON.stringify(values),
    credentials: 'same-origin',
    redirect: 'error',
  })
  return readValidation(response)
}
