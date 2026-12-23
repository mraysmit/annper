// @vitest-environment jsdom
import { fireEvent, render, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { OrderEditor } from './OrderEditor';

it('keeps local input and descriptions distinct even for identical initial orders', () => {
  const initial = Object.freeze({ amount: '0.00', orderDate: '2028-02-29' });
  const editor = <OrderEditor heading="Test values" initial={initial} />;
  const { container, unmount } = render(<>{editor}{editor}</>);
  const [first, second] = within(container).getAllByRole<HTMLInputElement>('textbox', { name: 'Amount' });
  if (!first || !second) throw new Error('Missing editor');
  fireEvent.change(first, { target: { value: '12.' } });
  expect(first.value).toBe('12.');
  expect(second.value).toBe('0.00');
  expect(first.getAttribute('aria-describedby')).not.toBe(second.getAttribute('aria-describedby'));
  unmount();
});
