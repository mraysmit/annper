import type { Draft, Result } from './api';

export type Editor = {
  draft: Draft;
  status: { kind: 'idle' } | { kind: 'pending'; id: number } | Result;
};

type Event =
  | { type: 'edit'; field: keyof Draft; value: string }
  | { type: 'submit'; id: number }
  | { type: 'finish'; id: number; result: Result };

export function update(editor: Editor, event: Event): Editor {
  switch (event.type) {
    case 'edit':
      return {
        draft: { ...editor.draft, [event.field]: event.value },
        status: { kind: 'idle' },
      };
    case 'submit':
      return { ...editor, status: { kind: 'pending', id: event.id } };
    case 'finish':
      if (editor.status.kind !== 'pending' || editor.status.id !== event.id) return editor;
      return { ...editor, status: event.result };
  }
}
