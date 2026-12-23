import { type SubmitEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/button';
import { Modal } from '@/components/modal';
import { TextField } from '@/components/text-field';
import { api, toAppError } from '@/ipc/client';
import type { InvalidName } from '@/ipc/generated/InvalidName';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { fileErrorMessage, nameProblemMessage } from './messages';

interface RenameDialogProps {
  file: ReviewFile;
  onRename: (name: string) => Promise<void>;
  onClose: () => void;
}

const extensionOf = (name: string) => /.\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? '';

export function RenameDialog({ file, onRename, onClose }: RenameDialogProps) {
  const [name, setName] = useState(file.name);
  const [problem, setProblem] = useState<InvalidName | null>(null);
  const [failure, setFailure] = useState<string>();
  const field = useRef<HTMLInputElement>(null);

  // Without the extension, as File Explorer does.
  const selectName = () => {
    const extension = extensionOf(file.name);
    field.current?.focus();
    field.current?.setSelectionRange(0, file.name.length - (extension ? extension.length + 1 : 0));
  };

  // The backend knows Windows' rules. Asking takes well under a frame.
  useEffect(() => {
    let current = true;
    void api.checkName(name).then((result) => current && setProblem(result));
    return () => {
      current = false;
    };
  }, [name]);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (problem) return;
    if (name === file.name) {
      onClose();
      return;
    }
    try {
      await onRename(name);
      onClose();
    } catch (reason) {
      const error = toAppError(reason);
      setFailure(
        error.code === 'name_taken'
          ? `That name is taken. “${error.suggestion}” is free.`
          : fileErrorMessage(error, file.name),
      );
    }
  };

  const error = problem ? nameProblemMessage(problem) : failure;
  const changesType = !problem && extensionOf(name) !== extensionOf(file.name);
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title="Rename" onOpenFocus={selectName}>
      <form onSubmit={submit} className="flex flex-col gap-2">
        <TextField
          label="Name"
          hideLabel
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setFailure(undefined);
          }}
          ref={field}
          {...(error !== undefined && { error })}
        />
        {changesType && (
          <p className="text-text-2">
            Changing the part after the dot may stop this file from opening in its usual app.
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" tone="primary" disabled={problem !== null}>
            Rename
          </Button>
        </div>
      </form>
    </Modal>
  );
}
