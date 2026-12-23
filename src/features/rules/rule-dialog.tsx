import { FolderInput } from 'lucide-react';
import { type SubmitEvent, useId, useState } from 'react';
import { Button } from '@/components/button';
import { InlineError } from '@/components/inline-error';
import { Modal } from '@/components/modal';
import { Select } from '@/components/select';
import { TextField } from '@/components/text-field';
import { api } from '@/ipc/client';
import type { Destination } from '@/ipc/generated/Destination';
import type { Folder } from '@/ipc/generated/Folder';
import type { Rule } from '@/ipc/generated/Rule';

const MEGABYTE = 1024 * 1024;

interface RuleDialogProps {
  /** Left out for a new rule. */
  rule?: Rule | undefined;
  folders: readonly Folder[];
  onSaved: () => void;
  onClose: () => void;
}

/** "PDF, .docx" becomes ["pdf", "docx"]. */
export function readExtensions(text: string): string[] {
  const parts = text.split(/[\s,;]+/).map((part) => part.replace(/^[*.]+/, '').toLowerCase());
  return [...new Set(parts.filter((part) => part !== ''))];
}

/** Empty means no limit; `null` means it isn't a number that makes sense. */
export function readNumber(text: string): number | null {
  if (text.trim() === '') return 0;
  const value = Number(text.replace(',', '.'));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

export function RuleDialog({ rule, folders, onSaved, onClose }: RuleDialogProps) {
  const folderLabel = useId();
  const known = rule?.rule;
  const [types, setTypes] = useState(known?.extensions.join(', ') ?? '');
  const [contains, setContains] = useState(known?.nameContains ?? '');
  const [size, setSize] = useState(known?.minSize ? String(known.minSize / MEGABYTE) : '');
  const [age, setAge] = useState(known?.minAgeDays ? String(known.minAgeDays) : '');
  const [folder, setFolder] = useState(String(known?.folderId ?? 'any'));
  const [destination, setDestination] = useState<Destination | undefined>(rule?.destination);
  const [problem, setProblem] = useState<string>();

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    const extensions = readExtensions(types);
    const megabytes = readNumber(size);
    const days = readNumber(age);
    if (megabytes === null || days === null) {
      setProblem('Size and age need to be numbers.');
      return;
    }
    if (extensions.length === 0 && contains.trim() === '' && megabytes === 0 && days === 0) {
      setProblem('Add at least one condition, or the rule would move every file.');
      return;
    }
    if (!destination) {
      setProblem('Choose where the files should go.');
      return;
    }
    await api.saveRule(rule?.id ?? null, {
      name: '',
      enabled: known?.enabled ?? true,
      folderId: folder === 'any' ? null : Number(folder),
      extensions,
      nameContains: contains.trim(),
      minSize: Math.round(megabytes * MEGABYTE),
      minAgeDays: Math.round(days),
      destinationId: destination.id,
    });
    onSaved();
  };

  const pick = async () => {
    try {
      const picked = await api.pickDestination();
      if (picked) setDestination(picked);
    } catch {
      setProblem('Files can’t be moved to that folder. Choose another.');
    }
  };

  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title={rule ? 'Change rule' : 'New rule'}
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-text-2">Moves files that meet every condition you fill in.</p>
        <TextField
          label="File types"
          placeholder="pdf, docx"
          value={types}
          onChange={({ target }) => setTypes(target.value)}
        />
        <TextField
          label="Name contains"
          placeholder="invoice"
          value={contains}
          onChange={({ target }) => setContains(target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="At least this large, in MB"
            inputMode="decimal"
            value={size}
            onChange={({ target }) => setSize(target.value)}
          />
          <TextField
            label="Not changed for this many days"
            inputMode="numeric"
            value={age}
            onChange={({ target }) => setAge(target.value)}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span id={folderLabel}>In folder</span>
          <Select
            aria-labelledby={folderLabel}
            value={folder}
            options={[
              { value: 'any', label: 'All folders' },
              ...folders.map(({ id, name }) => ({ value: String(id), label: name })),
            ]}
            onValueChange={setFolder}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div>Move to</div>
            <div className="truncate text-caption text-text-2">
              {destination?.path ?? 'Not chosen yet'}
            </div>
          </div>
          <Button icon={FolderInput} onClick={() => void pick()}>
            Choose folder
          </Button>
        </div>
        {problem && <InlineError>{problem}</InlineError>}
        <div className="mt-2 flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" tone="primary">
            Save rule
          </Button>
        </div>
      </form>
    </Modal>
  );
}
