import { useVirtualizer } from '@tanstack/react-virtual';
import { ChevronRight } from 'lucide-react';
import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { FolderColorMenu } from '@/components/folder-color-menu';
import { FolderPicture } from '@/features/folders/folder-icon';
import { FolderSizeText, sizeText } from '@/features/folders/folder-size';
import type { SizedFolder } from '@/features/folders/use-subfolders';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { formatDateTime, formatSize, plural } from '@/lib/format';
import { FileKindIcon } from './file-kind-icon';
import type { Layout, Section } from './layout';
import type { FileList } from './use-file-list';

const ROW = 40;
const decided = { no: '', kept: 'Kept', later: 'Later' } as const;

interface FileTableProps {
  layout: Layout;
  folders: readonly SizedFolder[];
  list: FileList;
  closed: ReadonlySet<string>;
  onToggle: (section: Section) => void;
  selected: ReadonlySet<number>;
  onSelect: (ids: ReadonlySet<number>) => void;
  onSelectAll: () => void;
  onOpen: (file: ReviewFile) => void;
  onOpenFolder: (folder: SizedFolder) => void;
  /** Leaves this folder for the one around it. */
  onUp: () => void;
  onTrash: () => void;
  /** Where the files come from different folders. */
  showLocation: boolean;
  /** The date to show, which is the one that was sorted by. */
  showCreated: boolean;
}

/** A list that works like File Explorer's: click, Ctrl, Shift, arrows and Space. */
export function FileTable({
  layout,
  folders,
  list,
  closed,
  onToggle,
  selected,
  onSelect,
  onSelectAll,
  onOpen,
  onOpenFolder,
  onUp,
  onTrash,
  showLocation,
  showCreated,
}: FileTableProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  /** Where a range began. */
  const anchor = useRef(0);
  const total = layout.count;
  const rows = useVirtualizer({
    count: total,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    overscan: 10,
  });
  const visible = rows.getVirtualItems();
  const files = visible.flatMap(({ index }) => {
    const row = layout.at(index);
    return row?.kind === 'file' ? [row.index] : [];
  });
  const [first, last] = [files[0], files.at(-1)];
  const { show } = list;
  useEffect(() => {
    if (first !== undefined && last !== undefined) show(first, last);
  }, [show, first, last]);

  const fileAt = (index: number) => {
    const row = layout.at(index);
    return row?.kind === 'file' ? list.at(row.index) : undefined;
  };
  const range = (to: number) => {
    const [from, until] = [Math.min(anchor.current, to), Math.max(anchor.current, to)];
    const ids = new Set<number>();
    for (let index = from; index <= until; index++) {
      const file = fileAt(index);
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
    const file = fileAt(index);
    setActive(index);
    if (!file) return;
    if (event.shiftKey) {
      onSelect(range(index));
      return;
    }
    anchor.current = index;
    onSelect(event.ctrlKey ? toggle(file.id) : new Set([file.id]));
  };
  /** What Enter does, and a click on anything but a file. */
  const enter = (index: number) => {
    const row = layout.at(index);
    if (row?.kind === 'header') onToggle(row.section);
    else if (row?.kind === 'folder') {
      const folder = folders[row.index];
      if (folder) onOpenFolder(folder);
    } else {
      const file = fileAt(index);
      if (file) onOpen(file);
    }
  };

  const keyDown = (event: KeyboardEvent) => {
    // Alt with an arrow leads to the folder around this one.
    if (event.altKey) return;
    const steps: Record<string, number> = {
      ArrowDown: 1,
      ArrowUp: -1,
      PageDown: 10,
      PageUp: -10,
      Home: -total,
      End: total,
    };
    const step = steps[event.key];
    const row = layout.at(active);
    const file = fileAt(active);
    if (step !== undefined) {
      const next = Math.max(0, Math.min(total - 1, active + step));
      rows.scrollToIndex(next);
      if (event.ctrlKey) setActive(next);
      else choose(next, event);
    } else if (event.key === ' ' && file) {
      anchor.current = active;
      onSelect(toggle(file.id));
    } else if (event.key === 'Enter') enter(active);
    else if (event.key === ' ' && row?.kind === 'header') onToggle(row.section);
    else if (event.key === 'Backspace') onUp();
    else if (event.key === 'Delete' && !event.repeat) onTrash();
    else if (event.key === 'Escape') onSelect(new Set());
    else if (event.key.toLowerCase() === 'a' && event.ctrlKey) onSelectAll();
    else return;
    event.preventDefault();
  };

  const draw = (index: number, start: number) => {
    const row = layout.at(index);
    const shared = {
      id: `file-${index}`,
      'aria-posinset': index + 1,
      'aria-setsize': total,
      'data-active': index === active,
      style: { height: ROW, transform: `translateY(${start}px)` },
    } as const;
    if (row?.kind === 'header') {
      const { section } = row;
      const isOpen = !closed.has(section.key);
      const count =
        section.kind === 'folder'
          ? plural(section.count, 'folder', 'folders')
          : plural(section.count, 'file', 'files');
      return (
        // biome-ignore lint/a11y/useKeyWithClickEvents: the list handles the keys for its active row.
        // biome-ignore lint/a11y/useFocusableInteractive: focus stays on the list.
        <div
          key={`header ${section.key}`}
          role="option"
          {...shared}
          aria-selected={false}
          aria-label={`${section.label}, ${count}, ${isOpen ? 'open' : 'closed'}`}
          onClick={() => {
            setActive(index);
            onToggle(section);
          }}
          className="list-header"
        >
          <ChevronRight
            aria-hidden
            size={16}
            className={`shrink-0 transition-transform duration-quick ${isOpen ? 'rotate-90' : ''}`}
          />
          <span className="truncate font-strong">{section.label}</span>
          <span className="shrink-0 text-caption text-text-2 tabular-nums">
            {count}
            {section.bytes !== undefined && `, ${formatSize(section.bytes)}`}
          </span>
        </div>
      );
    }
    if (row?.kind === 'folder') {
      const folder = folders[row.index];
      if (!folder) return null;
      return (
        <FolderColorMenu key={`folder ${folder.key}`} path={folder.path} name={folder.name}>
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: the list handles the keys for its active row. */}
          {/* biome-ignore lint/a11y/useFocusableInteractive: focus stays on the list. */}
          <div
            role="option"
            {...shared}
            aria-selected={false}
            aria-label={`Open folder ${folder.name}, ${sizeText(folder) ?? 'measuring'}`}
            onClick={() => onOpenFolder(folder)}
            className="list-row group/row"
          >
            <span className="-mx-1.5 flex shrink-0">
              <FolderPicture path={folder.path} small />
            </span>
            <span className="min-w-0 grow truncate">{folder.name}</span>
            <Cell width="w-32">
              {folder.pending > 0 && `${plural(folder.pending, 'file', 'files')} to review`}
            </Cell>
            <Cell width="w-40" className="narrow:hidden">
              {formatDateTime(folder.modifiedAt)}
            </Cell>
            <Cell width="w-18">
              <FolderSizeText folder={folder} />
            </Cell>
            <ChevronRight
              aria-hidden
              size={16}
              className="shrink-0 text-text-3 transition-transform duration-quick group-hover/row:translate-x-0.5"
            />
          </div>
        </FolderColorMenu>
      );
    }
    const file = fileAt(index);
    return (
      // biome-ignore lint/a11y/useKeyWithClickEvents: the list handles the keys for its active row.
      // biome-ignore lint/a11y/useFocusableInteractive: focus stays on the list.
      <div
        key={file?.id ?? `loading ${index}`}
        role="option"
        {...shared}
        aria-selected={file !== undefined && selected.has(file.id)}
        onClick={(event) => choose(index, event)}
        onDoubleClick={() => file && onOpen(file)}
        className="list-row"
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
            <Cell width="w-12" className="text-left">
              {decided[file.state]}
            </Cell>
            <Cell width="w-40" className="narrow:hidden">
              {formatDateTime(showCreated ? file.createdAt : file.modifiedAt)}
            </Cell>
            <Cell width="w-18">{formatSize(file.size)}</Cell>
            {/* As wide as the arrow of a folder, so the sizes line up. */}
            {folders.length > 0 && <span className="w-4 shrink-0" />}
          </>
        )}
      </div>
    );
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
        {visible.map(({ index, start }) => draw(index, start))}
      </div>
    </div>
  );
}

function Cell({
  width,
  className = '',
  children,
}: {
  width: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`${width} shrink-0 truncate text-right text-caption text-text-2 tabular-nums ${className}`}
    >
      {children}
    </span>
  );
}
