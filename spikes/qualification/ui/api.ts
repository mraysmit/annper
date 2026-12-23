import { z } from 'zod';
import type { paths } from '../target/contract';

const endpoint = '/api/v1/trial/order-values';
type Post = paths[typeof endpoint]['post'];
export type Draft = Post['requestBody']['content']['application/json'];
type Returned = Post['responses'][200]['content']['application/json'];
type Problem = Post['responses'][422]['content']['application/json'];

const values: z.ZodType<Returned> = z.object({
  amount: z.string().regex(/^[0-9]{1,17}\.[0-9]{2}$/),
  orderDate: z.string().date(),
}).strict();

const problem: z.ZodType<Problem> = z.object({
  field: z.enum(['amount', 'orderDate']),
  code: z.literal('invalid_value'),
}).strict();

export type Result =
  | { kind: 'valid'; values: Returned }
  | { kind: 'invalid'; problem: Problem }
  | { kind: 'transport' | 'protocol' | 'cancelled' };

export async function validate(draft: Draft, signal: AbortSignal, origin = ''): Promise<Result> {
  try {
    const response = await fetch(origin + endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ amount: draft.amount, orderDate: draft.orderDate }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
      await response.body?.cancel();
      return { kind: 'protocol' };
    }
    const body: unknown = await response.json();
    if (response.status === 200) return { kind: 'valid', values: values.parse(body) };
    if (response.status === 422) return { kind: 'invalid', problem: problem.parse(body) };
    return { kind: 'protocol' };
  } catch (error) {
    if (signal.aborted) return { kind: 'cancelled' };
    if (error instanceof SyntaxError || error instanceof z.ZodError) return { kind: 'protocol' };
    return { kind: 'transport' };
  }
}
