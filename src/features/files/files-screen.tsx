import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  ChevronRight,
  Filter,
  Folder as FolderIcon,
  FolderInput,
  Play,
  SearchX,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { GlassBar } from '@/components/glass-bar';
import { IconButton } from '@/components/icon-button';
import { Menu, MenuItem, MenuSeparator } from '@/components/menu';
import { Select } from '@/components/select';
import { useBatch } from '@/features/batch/use-batch';
import { ActionButton } from '@/features/review/action-bar';
import { DestinationMenu } from '@/features/review/destination-menu';
import { api } from '@/ipc/client';
import type { Destination } from '@/ipc/generated/Destination';
import type { FileQuery } from '@/ipc/generated/FileQuery';
import type { FileType } from '@/ipc/generated/FileType';
import type { SortBy } from '@/ipc/generated/SortBy';
import type { Subfolder } from '@/ipc/generated/Subfolder';
import { formatCount, formatSize, plural } from '@/lib/format';
import { system } from '@/lib/system';
import { FileTable } from './file-table';
import { useFileList } from './use-file-list';

const sorts: readonly { value: SortBy; label: string }[] = [
  { value: 'modified', label: 'Date modified' },
  { value: 'created', label: 'Date created' },
  { value: 'name', label: 'Name' },
  { value: 'size', label: 'Size' },
  { value: 'type', label: 'Type' },
];

interface FilesScreenProps {
  title: string;
  /** `null` to search every folder. */
  folderId: number | null;
  text: string;
  revision: number;
  onChange: () => void;
  /** Goes through these files one at a time, beginning with one if given. */
  onReview: (query: FileQuery, startAt?: number) => void;
}

interface Place {
  readonly key: string;
  readonly name: string;
}

export function FilesScreen({
  title,
  folderId,
  text,
  revision,
  onChange,
  onReview,
}: FilesScreenProps) {
  const sortLabel = useId();
  const [path, setPath] = useState<readonly Place[]>([]);
  const [folders, setFolders] = useState<readonly Subfolder[]>([]);
  const [types, setTypes] = useState<readonly FileType[]>([]);
  const [extensions, setExtensions] = useState<readonly string[]>([]);
  const [sort, setSort] = useState<SortBy>('modified');
  const [descending, setDescending] = useState(true);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [destinations, setDestinations] = useState<readonly Destination[] | null>(null);
  const [changes, setChanges] = useState(0);

  const within = path.at(-1)?.key ?? '';
  // Looking for something means looking everywhere below here.
  const narrowed = text.trim() !== '' || extensions.length > 0 || folderId === null;
  const query: FileQuery = {
    folderId,
    within,
    recursive: narrowed,
    text,
    extensions: [...extensions],
  };
  const list = useFileList(query, sort, descending, revision + changes);
  const changed = useCallback(() => {
    setSelected(new Set());
    setChanges((count) => count + 1);
    onChange();
  }, [onChange]);
  const batch = useBatch(changed);

  // biome-ignore lint/correctness/useExhaustiveDependencies: changes on disk can change both.
  useEffect(() => {
    if (folderId !== null) void api.subfolders(folderId, within).then(setFolders);
    void api.fileTypes(folderId).then(setTypes);
  }, [folderId, within, revision, changes]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: another list, another selection.
  useEffect(() => setSelected(new Set()), [folderId, within, text, extensions]);

  const ids = [...selected];
  const trash = () =>
    void batch.ask({
      kind: 'trash',
      ids,
      title: (files) => `Move ${files} to the ${system.trash}?`,
      confirmLabel: (files) => `Move ${files} to ${system.trash}`,
      run: (confirmed) => api.trashFiles(ids, confirmed),
      done: (files) => `Moved ${files} to the ${system.trash}`,
    });
  const move = (destination: Destination) => {
    setDestinations(null);
    void batch.ask({
      kind: 'move',
      ids,
      title: (files) => `Move ${files} to ${destination.name}?`,
      confirmLabel: (files) => `Move ${files}`,
      description: 'Files whose name is already taken there stay where they are.',
      run: (confirmed) => api.moveFiles(ids, destination.id, confirmed),
      done: (files) => `Moved ${files} to ${destination.name}`,
    });
  };
  const pick = async () => {
    setDestinations(null);
    try {
      const picked = await api.pickDestination();
      if (picked) move(picked);
    } catch (reason) {
      batch.report(reason);
    }
  };
  const toggleType = (extension: string) =>
    setExtensions((chosen) =>
      chosen.includes(extension)
        ? chosen.filter((other) => other !== extension)
        : [...chosen, extension],
    );
  const typeName = (extension: string) => (extension === '' ? 'No extension' : `.${extension}`);

  return (
    <div data-fills className="relative flex min-h-0 grow flex-col">
      <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 px-6 py-2">
        <h1 className="min-w-0 truncate font-display text-file-name font-strong">{title}</h1>
        <p role="status" className="grow truncate text-text-2 tabular-nums">
          {list.total !== undefined &&
            `${plural(list.total, 'file', 'files')}, ${formatSize(list.bytes)}`}
        </p>
        <Menu
          align="end"
          trigger={
            <Button icon={Filter} tone={extensions.length > 0 ? 'primary' : 'neutral'}>
              {extensions.length > 0 ? extensions.map(typeName).join(', ') : 'All types'}
            </Button>
          }
        >
          <div className="max-h-88 overflow-y-auto">
            {extensions.length > 0 && (
              <>
                <MenuItem icon={X} onSelect={() => setExtensions([])}>
                  Show all types
                </MenuItem>
                <MenuSeparator />
              </>
            )}
            {types.map(({ extension, files }) => (
              <MenuItem
                key={extension}
                {...(extensions.includes(extension) && { icon: Check })}
                shortcut={formatCount(files)}
                onSelect={() => toggleType(extension)}
              >
                {typeName(extension)}
              </MenuItem>
            ))}
          </div>
        </Menu>
        <span id={sortLabel} className="sr-only">
          Sort by
        </span>
        <Select aria-labelledby={sortLabel} value={sort} options={sorts} onValueChange={setSort} />
        <IconButton
          icon={descending ? ArrowDownWideNarrow : ArrowUpNarrowWide}
          label={descending ? 'Sorted high to low' : 'Sorted low to high'}
          onClick={() => setDescending(!descending)}
        />
        <Button icon={Play} disabled={!list.total} onClick={() => onReview(query)}>
          Review these
        </Button>
      </header>

      {folderId !== null && path.length > 0 && (
        <nav aria-label="Folder" className="flex flex-wrap items-center gap-1 px-5 pb-2">
          {[{ key: '', name: title }, ...path].map((place, depth) => (
            <span key={place.key} className="flex items-center gap-1">
              {depth > 0 && <ChevronRight aria-hidden size={16} className="text-text-3" />}
              <button
                type="button"
                aria-current={depth === path.length ? 'location' : undefined}
                onClick={() => setPath(path.slice(0, depth))}
                className="rounded-small px-1 hover:bg-hover aria-[current=location]:font-strong"
              >
                {place.name}
              </button>
            </span>
          ))}
        </nav>
      )}
      {folderId !== null && !narrowed && folders.length > 0 && (
        <ul
          aria-label="Subfolders"
          className="flex max-h-28 shrink-0 flex-wrap gap-2 overflow-y-auto px-6 pb-3"
        >
          {folders.map((folder) => (
            <li key={folder.key}>
              <button
                type="button"
                onClick={() => setPath([...path, folder])}
                className="flex h-control items-center gap-2 rounded-control border border-line px-3 hover:bg-hover active:bg-pressed"
              >
                <FolderIcon aria-hidden size={16} strokeWidth={1.5} />
                <span className="max-w-60 truncate">{folder.name}</span>
                <span className="text-caption text-text-2 tabular-nums">
                  {formatCount(folder.files)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {list.total === 0 ? (
        <EmptyState icon={SearchX} title={narrowed ? 'No matching files' : 'No files here'}>
          {narrowed
            ? 'Try a shorter part of the name, or another type.'
            : folders.length > 0
              ? 'The files are in the folders above.'
              : 'New files show up here when you open Sorty.'}
        </EmptyState>
      ) : (
        <FileTable
          list={list}
          selected={selected}
          onSelect={setSelected}
          onSelectAll={() => void api.allFileIds(query).then((all) => setSelected(new Set(all)))}
          onOpen={(file) => onReview(query, file.id)}
          onTrash={trash}
          showLocation={narrowed}
        />
      )}

      {selected.size > 0 && (
        <GlassBar label="Selected files" className="pl-5">
          <span role="status" className="mr-3 font-strong tabular-nums">
            {formatCount(selected.size)} selected
          </span>
          <DestinationMenu
            destinations={destinations}
            onOpen={() => void api.recentDestinations().then(setDestinations)}
            onClose={() => setDestinations(null)}
            onChoose={move}
            onPick={() => void pick()}
            trigger={<ActionButton icon={FolderInput} label="Move" />}
          />
          <ActionButton
            icon={Trash2}
            color="text-trash"
            label="Trash"
            shortcut="Delete"
            onClick={trash}
          />
          <ActionButton icon={X} label="Clear" onClick={() => setSelected(new Set())} />
        </GlassBar>
      )}
      {batch.dialogs}
    </div>
  );
}
