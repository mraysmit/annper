import { expect, it } from 'vitest';
import { update, type Editor } from './state';

const draft = { amount: '2', orderDate: '2028-02-29' };
const idle: Editor = { draft, status: { kind: 'idle' } };
const first = update(idle, { type: 'submit', id: 1 });
const late = { type: 'finish', id: 1, result: { kind: 'transport' } } as const;

it('invalidates results on edit, including replies already in transit', () => {
  const edited = update(first, { type: 'edit', field: 'amount', value: '3.' });
  expect(update(edited, late)).toBe(edited);
  expect(edited.draft).toEqual({ ...draft, amount: '3.' });
});

it('keeps only the current result without normalizing the draft or changing a sibling', () => {
  const second = update(first, { type: 'submit', id: 2 });
  expect(update(second, late)).toBe(second);
  const result = { kind: 'valid', values: { ...draft, amount: '2.00' } } as const;
  const done = update(second, { type: 'finish', id: 2, result });
  expect(update(done, late)).toEqual({ draft, status: result });
  expect(update(first, late).status.kind).toBe('transport');
  expect(idle.status.kind).toBe('idle');
});
