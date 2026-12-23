import { useEffect, useId, useReducer, useRef, type FormEvent } from 'react';
import { Button, Input, type InputRef } from 'antd';
import {
  CheckCircleOutlined, ClockCircleOutlined, ExclamationCircleOutlined,
  SafetyCertificateOutlined, SyncOutlined,
} from '@ant-design/icons';
import { validate, type Draft } from './api';
import { update, type Editor } from './state';

const fields = {
  amount: {
    label: 'Amount', hint: 'Up to 17 digits and 2 decimal places.',
    error: 'Enter a non-negative amount, such as 125.50.',
  },
  orderDate: {
    label: 'Order date', hint: 'Use YYYY-MM-DD.',
    error: 'Enter a valid date, such as 2028-02-29.',
  },
};

function ResultPanel({ status }: Pick<Editor, 'status'>) {
  const valid = status.kind === 'valid';
  const waiting = status.kind === 'pending';
  const failed = ['transport', 'protocol', 'invalid'].includes(status.kind);
  const title = valid ? 'Values validated' : waiting ? 'Validating…'
    : status.kind === 'invalid' ? 'Check your entries'
    : failed ? 'Validation unavailable' : 'Awaiting validation';
  const Icon = valid ? CheckCircleOutlined : waiting ? SyncOutlined
    : failed ? ExclamationCircleOutlined : ClockCircleOutlined;
  return (
    <aside className={failed ? 'failed' : valid ? 'success' : ''} aria-label="Validation result">
      <h2>Validation result</h2>
      <div role="status" aria-atomic="true">
        <div className="summary"><Icon spin={waiting} aria-hidden />{title}</div>
        {status.kind === 'transport' && <p>Couldn’t reach the server. Try again.</p>}
        {status.kind === 'protocol' && <p>Unexpected server response. Try again.</p>}
        {status.kind === 'invalid' && <p>Correct the highlighted field and validate again.</p>}
        <dl>
          <dt>Amount</dt><dd>{valid ? status.values.amount : '—'}</dd>
          <dt>Order date</dt><dd>{valid ? status.values.orderDate : '—'}</dd>
        </dl>
      </div>
    </aside>
  );
}

export function OrderEditor({ initial, heading }: { initial: Draft; heading: string }) {
  const [editor, dispatch] = useReducer(update, { draft: initial, status: { kind: 'idle' } });
  const { draft, status } = editor;
  const prefix = useId();
  const inputs = useRef<Partial<Record<keyof Draft, InputRef | null>>>({});
  const sequence = useRef(0);
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    // A background tab must never take focus away from the current editor.
    if (status.kind === 'invalid') {
      const control = inputs.current[status.problem.field];
      if (control?.input?.closest('form')?.contains(document.activeElement)) control.focus();
    }
  }, [status]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (status.kind === 'pending') return;
    const id = ++sequence.current;
    const controller = new AbortController();
    request.current = controller;
    dispatch({ type: 'submit', id });
    const result = await validate(draft, controller.signal);
    if (!controller.signal.aborted) dispatch({ type: 'finish', id, result });
  }

  function field(name: keyof Draft) {
    const id = prefix + name;
    const { hint, error, label } = fields[name];
    const invalid = status.kind === 'invalid' && status.problem.field === name;
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <Input id={id} value={draft[name]} autoComplete="off" spellCheck={false}
          ref={input => { inputs.current[name] = input; }}
          inputMode={name === 'amount' ? 'decimal' : 'text'}
          aria-required="true" aria-invalid={invalid} aria-describedby={id + '-hint'}
          status={invalid ? 'error' : undefined}
          onChange={event => {
            request.current?.abort();
            dispatch({ type: 'edit', field: name, value: event.target.value });
          }} />
        <div id={id + '-hint'} className={invalid ? 'error' : 'hint'}>{invalid ? error : hint}</div>
      </div>
    );
  }

  return (
    <div className="editor">
      <form onSubmit={submit}>
        <h2>{heading}</h2>
        {field('amount')}
        {field('orderDate')}
        <Button type="primary" htmlType="submit" icon={<SafetyCertificateOutlined aria-hidden />}
          aria-disabled={status.kind === 'pending'}>Validate values</Button>
      </form>
      <ResultPanel status={status} />
    </div>
  );
}
