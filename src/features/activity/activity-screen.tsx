import { FolderInput, History, type LucideIcon, Pencil, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { useBatch } from '@/features/batch/use-batch';
import { forget, updateHistory } from '@/features/review/session';
import { api } from '@/ipc/client';
import type { ActivityEntry } from '@/ipc/generated/ActivityEntry';
import type { ActivityKind } from '@/ipc/generated/ActivityKind';
import { formatDay, formatTime } from '@/lib/format';
import { system } from '@/lib/system';

const icons: Record<ActivityKind, LucideIcon> = {
  move: FolderInput,
  rename: Pencil,
  trash: Trash2,
};
/** Matches ACTIVITY_PAGE in src-tauri/src/commands.rs. */
const PAGE = 100;

function describe({ kind, source, destination }: ActivityEntry): string {
  if (kind === 'trash') return `From ${source} to the ${system.trash}`;
  if (kind === 'rename') return `Renamed to ${destination}, in ${source}`;
  return `From ${source} to ${destination}`;
}

export function ActivityScreen({ onChange }: { onChange: () => void }) {
  const [entries, setEntries] = useState<readonly ActivityEntry[]>();
  const [more, setMore] = useState(false);

  const load = useCallback(async () => {
    const newest = await api.listActivity(null);
    setEntries(newest);
    setMore(newest.length === PAGE);
  }, []);
  useEffect(() => void load(), [load]);
  const changed = useCallback(() => {
    void load();
    onChange();
  }, [load, onChange]);
  const batch = useBatch(changed);

  const older = async () => {
    const next = await api.listActivity(entries?.at(-1)?.id ?? null);
    setEntries((known) => [...(known ?? []), ...next]);
    setMore(next.length === PAGE);
  };
  const undo = async (entry: ActivityEntry) => {
    try {
      await api.undoActivity(entry.id);
      updateHistory((history) => forget(history, entry.id));
    } catch (reason) {
      batch.report(reason, entry.name);
    }
    changed();
  };

  if (entries === undefined) return null;
  if (entries.length === 0) {
    return (
      <EmptyState icon={History} title="Nothing has changed yet">
        Every file you move, rename or trash is listed here, and can be undone.
      </EmptyState>
    );
  }
  return (
    <div className="mx-auto w-full max-w-200 px-6 py-6">
      <h1 className="mb-4 font-display text-title font-strong">Activity</h1>
      <ul>
        {entries.map((entry, index) => {
          const Icon = icons[entry.kind];
          const day = formatDay(entry.at);
          const isNewDay = index === 0 || formatDay(entries[index - 1]?.at ?? 0) !== day;
          return (
            <li key={entry.id}>
              {isNewDay && <h2 className="pt-4 pb-1 text-caption text-text-2">{day}</h2>}
              <div className="flex min-h-14 items-center gap-3 border-b border-line py-2">
                <Icon aria-hidden size={16} strokeWidth={1.5} className="shrink-0 text-text-2" />
                <div className="min-w-0 grow">
                  <div className="truncate">{entry.name}</div>
                  <div title={describe(entry)} className="truncate text-caption text-text-2">
                    {describe(entry)}
                  </div>
                </div>
                <time className="shrink-0 text-caption text-text-2 tabular-nums">
                  {formatTime(entry.at)}
                </time>
                <div className="flex w-28 shrink-0 justify-end">
                  {entry.status === 'done' ? (
                    <Button aria-label={`Undo ${entry.name}`} onClick={() => void undo(entry)}>
                      Undo
                    </Button>
                  ) : (
                    <span className="text-caption text-text-2">
                      {
                        {
                          undone: 'Undone',
                          failed: 'Didn’t happen',
                          unclear: 'Interrupted',
                        }[entry.status]
                      }
                    </span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {more && (
        <div className="flex justify-center py-6">
          <Button onClick={() => void older()}>Show older</Button>
        </div>
      )}
      {batch.dialogs}
    </div>
  );
}
