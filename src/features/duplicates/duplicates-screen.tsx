import { CircleCheck, Copy, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '@/components/button';
import { Checkbox } from '@/components/checkbox';
import { EmptyState } from '@/components/empty-state';
import { GlassBar } from '@/components/glass-bar';
import { Progress } from '@/components/progress';
import { Select } from '@/components/select';
import { useBatch } from '@/features/batch/use-batch';
import { FileKindIcon } from '@/features/files/file-kind-icon';
import { ActionButton } from '@/features/review/action-bar';
import { api, onDuplicateProgress, toAppError } from '@/ipc/client';
import type { DuplicateGroup } from '@/ipc/generated/DuplicateGroup';
import type { DuplicateProgress } from '@/ipc/generated/DuplicateProgress';
import { formatCount, formatDateTime, formatSize, plural } from '@/lib/format';
import { system } from '@/lib/system';
import { type DuplicateOrder, duplicateOrders, sortGroups } from './sort-groups';

/** Groups drawn at first, and added with each "Show more". */
const SHOWN = 100;

export function DuplicatesScreen({ onChange }: { onChange: () => void }) {
  const [groups, setGroups] = useState<readonly DuplicateGroup[]>();
  const [searching, setSearching] = useState(false);
  const [progress, setProgress] = useState<DuplicateProgress>();
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  const [shown, setShown] = useState(SHOWN);
  const [order, setOrder] = useState<DuplicateOrder>('space');
  const orderLabel = useId();

  const search = useCallback(async () => {
    setSearching(true);
    setProgress(undefined);
    setChosen(new Set());
    try {
      setGroups(await api.findDuplicates());
    } catch (reason) {
      // Leaving the screen or pressing Stop ends up here too.
      if (toAppError(reason).code !== 'internal') throw reason;
    } finally {
      setSearching(false);
    }
  }, []);
  useEffect(() => onDuplicateProgress(setProgress), []);
  useEffect(() => () => void api.cancelDuplicates(), []);

  const changed = useCallback(() => {
    onChange();
    void search();
  }, [onChange, search]);
  const batch = useBatch(changed);

  const toggle = (id: number) =>
    setChosen((known) => {
      const next = new Set(known);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const chooseSpares = () =>
    setChosen(new Set(groups?.flatMap(({ files }) => files.slice(1).map(({ id }) => id))));
  const trash = () => {
    const ids = [...chosen];
    void batch.ask({
      kind: 'trash',
      ids,
      title: (files) => `Move ${files} to the ${system.trash}?`,
      confirmLabel: (files) => `Move ${files} to ${system.trash}`,
      description: 'Each one is compared again first, and an identical file always stays.',
      run: (confirmed) => api.trashDuplicates(ids, confirmed),
      done: (files) => `Moved ${files} to the ${system.trash}`,
    });
  };

  if (searching) {
    return (
      <div role="status" className="m-auto flex w-88 max-w-full flex-col gap-4 p-6 text-center">
        <h1 className="font-display text-title font-strong">Comparing files</h1>
        <Progress value={progress?.done ?? 0} max={progress?.total ?? 0} label="Files compared" />
        <p className="text-text-2 tabular-nums">
          {progress
            ? `${formatCount(progress.done)} of ${formatCount(progress.total)}`
            : 'Looking for files of the same size'}
        </p>
        <div>
          <Button icon={X} onClick={() => void api.cancelDuplicates()}>
            Stop
          </Button>
        </div>
      </div>
    );
  }
  if (!groups || groups.length === 0) {
    return (
      <>
        <EmptyState
          icon={groups ? CircleCheck : Copy}
          title={groups ? 'No duplicates' : 'Find duplicate files'}
          action={
            <Button tone="primary" onClick={() => void search()}>
              {groups ? 'Search again' : 'Find duplicates'}
            </Button>
          }
        >
          {groups
            ? 'Every file in your folders is different.'
            : 'Sorty compares what’s inside the files in your folders, not just their names. You choose what goes.'}
        </EmptyState>
        {batch.dialogs}
      </>
    );
  }

  const wasted = groups.reduce((sum, group) => sum + group.wasted, 0);
  return (
    <div data-fills className="relative flex min-h-0 grow flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 px-6">
        <h1 className="font-display text-file-name font-strong">Duplicates</h1>
        <p className="grow truncate text-text-2 tabular-nums">
          {plural(groups.length, 'group', 'groups')}, {formatSize(wasted)} in extra copies
        </p>
        <span id={orderLabel} className="sr-only">
          Sort by
        </span>
        <Select
          aria-labelledby={orderLabel}
          value={order}
          options={duplicateOrders}
          onValueChange={setOrder}
        />
        <Button onClick={chooseSpares}>Select all but the oldest</Button>
        <Button tone="quiet" onClick={() => void search()}>
          Search again
        </Button>
      </header>
      <ul className="min-h-0 grow overflow-y-auto px-6 pb-action-bar">
        {sortGroups(groups, order)
          .slice(0, shown)
          .map(({ files, wasted: extra }) => {
            const staying = files.filter(({ id }) => !chosen.has(id)).length;
            return (
              <li key={files[0]?.id} className="border-b border-line py-3">
                <h2 className="pb-1 text-caption text-text-2 tabular-nums">
                  {plural(files.length, 'copy', 'copies')} of {formatSize(files[0]?.size ?? 0)}, so{' '}
                  {formatSize(extra)} extra
                </h2>
                {files.map((file) => (
                  <Checkbox
                    key={file.id}
                    checked={chosen.has(file.id)}
                    // One copy always stays, so the last unselected one can't be selected.
                    disabled={staying === 1 && !chosen.has(file.id)}
                    onCheckedChange={() => toggle(file.id)}
                  >
                    <span className="flex min-w-0 items-center gap-3 py-1">
                      <FileKindIcon kind={file.kind} />
                      <span className="min-w-0">
                        <span className="block truncate">{file.name}</span>
                        <span className="block truncate text-caption text-text-2">
                          {staying === 1 && !chosen.has(file.id) && 'Stays. '}
                          {file.location}, {formatDateTime(file.modifiedAt)}
                        </span>
                      </span>
                    </span>
                  </Checkbox>
                ))}
              </li>
            );
          })}
        {groups.length > shown && (
          <li className="flex justify-center py-6">
            <Button onClick={() => setShown(shown + SHOWN)}>Show more</Button>
          </li>
        )}
      </ul>
      {chosen.size > 0 && (
        <GlassBar label="Selected files" className="pl-5">
          <span role="status" className="mr-3 font-strong tabular-nums">
            {formatCount(chosen.size)} selected
          </span>
          <ActionButton icon={Trash2} color="text-trash" label="Trash" onClick={trash} />
          <ActionButton icon={X} label="Clear" onClick={() => setChosen(new Set())} />
        </GlassBar>
      )}
      {batch.dialogs}
    </div>
  );
}
