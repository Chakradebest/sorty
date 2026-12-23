import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/button';
import { ConfirmDialog } from '@/components/dialog';
import { Modal } from '@/components/modal';
import { useToast } from '@/components/toast';
import { fileErrorMessage } from '@/features/review/messages';
import {
  type ActionKind,
  did,
  getHistory,
  inboxOf,
  redid,
  undid,
  updateHistory,
} from '@/features/review/session';
import { readShortcut } from '@/features/review/use-shortcuts';
import { api, toAppError } from '@/ipc/client';
import type { BatchResult } from '@/ipc/generated/BatchResult';
import type { FailedFile } from '@/ipc/generated/FailedFile';
import type { Summary } from '@/ipc/generated/Summary';
import { formatSize, plural } from '@/lib/format';

interface Request {
  kind: Extract<ActionKind, 'move' | 'trash'>;
  title: (files: string) => string;
  confirmLabel: (files: string) => string;
  description?: string;
  ids: readonly number[];
  run: (confirmed: Summary) => Promise<BatchResult>;
  /** For example "Moved 12 files to Invoices". */
  done: (files: string) => string;
}

/** Actions on several files: ask with count and size, do it, offer to undo. */
export function useBatch(onChange: () => void) {
  const toast = useToast();
  const [asking, setAsking] = useState<{ request: Request; summary: Summary }>();
  const [failed, setFailed] = useState<readonly FailedFile[]>([]);

  const report = useCallback(
    (reason: unknown, name = '') =>
      toast.show({ text: fileErrorMessage(toAppError(reason), name) }),
    [toast],
  );

  /** The last action, wherever it was made. */
  const step = useCallback(
    async (direction: 'undo' | 'redo') => {
      const entry = getHistory()[direction].at(-1);
      if (!entry) return;
      try {
        if (entry.operations.length > 0) await api[direction]();
        updateHistory(direction === 'undo' ? undid : redid);
        const text = direction === 'undo' ? `Put ${entry.file.name} back` : 'Done again';
        toast.show({ text });
      } catch (reason) {
        report(reason, entry.file.name);
      }
      onChange();
    },
    [onChange, report, toast],
  );

  /** Records what was done, and tells the user, including about what wasn't. */
  const finish = useCallback(
    (kind: Request['kind'], result: BatchResult, done: Request['done'], bytes = 0) => {
      const files = plural(result.done.length, 'file', 'files');
      if (result.done.length > 0) {
        const file = { id: -1, name: files, size: bytes };
        const entry = { source: inboxOf(-1), kind, file, operations: result.done };
        updateHistory((history) => did(history, entry));
        toast.show({ text: done(files), action: { label: 'Undo', run: () => void step('undo') } });
      }
      setFailed(result.failed);
      onChange();
    },
    [onChange, step, toast],
  );

  const ask = useCallback(
    async (request: Request) => {
      if (request.ids.length === 0) return;
      try {
        setAsking({ request, summary: await api.summarize(request.ids) });
      } catch (reason) {
        report(reason);
      }
    },
    [report],
  );

  const confirm = async () => {
    if (!asking) return;
    const { request, summary } = asking;
    try {
      finish(request.kind, await request.run(summary), request.done, summary.bytes);
    } catch (reason) {
      const error = toAppError(reason);
      // Something changed while the question was on screen, so nothing happened.
      if (error.code === 'internal') toast.show({ text: 'These files have changed. Try again.' });
      else report(error);
      onChange();
    }
  };

  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      const action = readShortcut(event);
      if (action !== 'undo' && action !== 'redo') return;
      event.preventDefault();
      void step(action);
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [step]);

  const files = plural(asking?.summary.count ?? 0, 'file', 'files');
  const dialogs: ReactNode = (
    <>
      <ConfirmDialog
        open={asking !== undefined}
        onOpenChange={() => setAsking(undefined)}
        title={asking?.request.title(files) ?? ''}
        confirmLabel={asking?.request.confirmLabel(files) ?? ''}
        tone={asking?.request.kind === 'trash' ? 'danger' : 'primary'}
        onConfirm={() => void confirm()}
      >
        {asking && `They take up ${formatSize(asking.summary.bytes)}. `}
        {asking?.request.description ?? 'You can undo this.'}
      </ConfirmDialog>
      {failed.length > 0 && (
        <Modal
          open
          onOpenChange={() => setFailed([])}
          title={`${plural(failed.length, 'file stays', 'files stay')} where ${failed.length === 1 ? 'it was' : 'they were'}`}
        >
          <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto text-text-2">
            {failed.map((file, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: names can repeat, and the list never changes.
              <li key={index} className="break-words">
                {fileErrorMessage(file.error, file.name)}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end">
            <Button tone="primary" onClick={() => setFailed([])}>
              Done
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
  return { ask, finish, report, dialogs };
}
