import { useVirtualizer } from '@tanstack/react-virtual';
import { type KeyboardEvent, type MouseEvent, useEffect, useRef, useState } from 'react';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { formatDateTime, formatSize } from '@/lib/format';
import { FileKindIcon } from './file-kind-icon';
import type { FileList } from './use-file-list';

const ROW = 40;
const decided = { no: '', kept: 'Kept', later: 'Later' } as const;

interface FileTableProps {
  list: FileList;
  selected: ReadonlySet<number>;
  onSelect: (ids: ReadonlySet<number>) => void;
  onSelectAll: () => void;
  onOpen: (file: ReviewFile) => void;
  onTrash: () => void;
  /** In search results, where the files come from different folders. */
  showLocation: boolean;
}

/** A list that works like File Explorer's: click, Ctrl, Shift, arrows and Space. */
export function FileTable({
  list,
  selected,
  onSelect,
  onSelectAll,
  onOpen,
  onTrash,
  showLocation,
}: FileTableProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  /** Where a range began. */
  const anchor = useRef(0);
  const total = list.total ?? 0;
  const rows = useVirtualizer({
    count: total,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    overscan: 10,
  });
  const visible = rows.getVirtualItems();
  const first = visible[0]?.index ?? 0;
  const last = visible.at(-1)?.index ?? 0;
  const { show } = list;
  useEffect(() => show(first, last), [show, first, last]);

  const range = (to: number) => {
    const [from, until] = [Math.min(anchor.current, to), Math.max(anchor.current, to)];
    const ids = new Set<number>();
    for (let index = from; index <= until; index++) {
      const file = list.at(index);
      if (file) ids.add(file.id);
    }
    return ids;
  };
  const toggle = (id: number) => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    return next;
  };
  const choose = (index: number, event: MouseEvent | KeyboardEvent) => {
    const file = list.at(index);
    setActive(index);
    if (!file) return;
    if (event.shiftKey) {
      onSelect(range(index));
      return;
    }
    anchor.current = index;
    onSelect(event.ctrlKey ? toggle(file.id) : new Set([file.id]));
  };

  const keyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowDown: 1,
      ArrowUp: -1,
      PageDown: 10,
      PageUp: -10,
      Home: -total,
      End: total,
    };
    const step = steps[event.key];
    const file = list.at(active);
    if (step !== undefined) {
      const next = Math.max(0, Math.min(total - 1, active + step));
      rows.scrollToIndex(next);
      if (event.ctrlKey) setActive(next);
      else choose(next, event);
    } else if (event.key === ' ' && file) {
      anchor.current = active;
      onSelect(toggle(file.id));
    } else if (event.key === 'Enter' && file) onOpen(file);
    else if (event.key === 'Delete' && !event.repeat) onTrash();
    else if (event.key === 'Escape') onSelect(new Set());
    else if (event.key.toLowerCase() === 'a' && event.ctrlKey) onSelectAll();
    else return;
    event.preventDefault();
  };

  return (
    <div
      ref={scroller}
      role="listbox"
      aria-label="Files"
      aria-multiselectable
      aria-activedescendant={total > 0 ? `file-${active}` : undefined}
      tabIndex={0}
      onKeyDown={keyDown}
      className="min-h-0 grow overflow-y-auto px-4 pb-action-bar -outline-offset-2"
    >
      <div className="relative" style={{ height: rows.getTotalSize() }}>
        {visible.map(({ index, start }) => {
          const file = list.at(index);
          const isSelected = file !== undefined && selected.has(file.id);
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: the list handles the keys for its active row.
            // biome-ignore lint/a11y/useFocusableInteractive: focus stays on the list.
            <div
              key={file?.id ?? `loading ${index}`}
              id={`file-${index}`}
              role="option"
              aria-selected={isSelected}
              aria-posinset={index + 1}
              aria-setsize={total}
              data-active={index === active}
              onClick={(event) => choose(index, event)}
              onDoubleClick={() => file && onOpen(file)}
              className="absolute inset-x-0 flex items-center gap-3 rounded-control px-2 hover:bg-hover aria-selected:bg-selected data-[active=true]:outline data-[active=true]:-outline-offset-1 data-[active=true]:outline-line"
              style={{ height: ROW, transform: `translateY(${start}px)` }}
            >
              {file && (
                <>
                  <FileKindIcon kind={file.kind} />
                  <div className="min-w-0 grow">
                    <div className="truncate">{file.name}</div>
                    {showLocation && (
                      <div className="truncate text-caption text-text-2">{file.location}</div>
                    )}
                  </div>
                  <span className="w-12 shrink-0 text-caption text-text-2">
                    {decided[file.state]}
                  </span>
                  <span className="w-40 shrink-0 text-right text-caption text-text-2 tabular-nums narrow:hidden">
                    {formatDateTime(file.modifiedAt)}
                  </span>
                  <span className="w-18 shrink-0 text-right text-caption text-text-2 tabular-nums">
                    {formatSize(file.size)}
                  </span>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
