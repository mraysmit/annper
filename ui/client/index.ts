import { z } from 'zod'
import type { paths } from '../target/generated/annper'

const path = '/api/v1/values/validate'
type Validate = paths[typeof path]['post']
export type Values = Validate['requestBody']['content']['application/json']
export type Problem = Validate['responses']['default']['content']['application/problem+json']
type Validated = Validate['responses'][200]['content']['application/json']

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

export type Validation =
  | { ok: true; correlationId: string; values: Validated }
  | { ok: false; correlationId: string; problem: Problem }

/** Reject malformed replies before they can reach either application. */
export async function readValidation(response: Response): Promise<Validation> {
  const correlationId = z.guid().parse(response.headers.get('X-Correlation-ID'))
  const media = response.headers.get('Content-Type')?.split(';')[0]?.trim()
  if (response.status === 200 && media === 'application/json') {
    return { ok: true, correlationId, values: valuesSchema.parse(await response.json()) }
  }
  if (response.status >= 400 && media === 'application/problem+json') {
    const problem = problemSchema.parse(await response.json())
    if (problem.status === response.status && problem.correlationId === correlationId) {
      return { ok: false, correlationId, problem }
    }
  }
  throw new Error('Inconsistent validation response')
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
