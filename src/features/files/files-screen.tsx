import { Check, Filter, FolderInput, Play, SearchX, Trash2, X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { GlassBar } from '@/components/glass-bar';
import { Menu, MenuItem, MenuSeparator } from '@/components/menu';
import { useBatch } from '@/features/batch/use-batch';
import type { Place } from '@/features/folders/place';
import { sortFolders, useSubfolders } from '@/features/folders/use-subfolders';
import { ActionButton } from '@/features/review/action-bar';
import { DestinationMenu } from '@/features/review/destination-menu';
import { api } from '@/ipc/client';
import type { Destination } from '@/ipc/generated/Destination';
import type { FileQuery } from '@/ipc/generated/FileQuery';
import type { FileType } from '@/ipc/generated/FileType';
import type { ListOrder } from '@/ipc/generated/ListOrder';
import { formatCount, formatSize, plural } from '@/lib/format';
import { usePreferences } from '@/lib/preferences';
import { system } from '@/lib/system';
import { FileTable } from './file-table';
import { groupLabel, periodsOf } from './groups';
import { layOut, type Section } from './layout';
import { OrderMenu } from './order-menu';
import { useFileList } from './use-file-list';

interface FilesScreenProps {
  /** Name of what is listed, such as a folder. */
  title: string;
  /** The same, or the way there. */
  heading?: ReactNode;
  /** Switches to another way of looking at it. */
  viewSwitch?: ReactNode;
  /** `null` to search every folder. */
  folderId: number | null;
  /** Key of a subfolder, or empty for the folder itself. */
  within?: string;
  text: string;
  revision: number;
  onChange: () => void;
  onOpenFolder?: (place: Place) => void;
  onUp?: () => void;
  /** Goes through these files one at a time, beginning with one if given. */
  onReview: (query: FileQuery, startAt?: number) => void;
}

export function FilesScreen({
  title,
  heading,
  viewSwitch,
  folderId,
  within = '',
  text,
  revision,
  onChange,
  onOpenFolder,
  onUp,
  onReview,
}: FilesScreenProps) {
  const { listSort, listDescending, listGroup } = usePreferences();
  const [types, setTypes] = useState<readonly FileType[]>([]);
  const [extensions, setExtensions] = useState<readonly string[]>([]);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [destinations, setDestinations] = useState<readonly Destination[] | null>(null);
  const [changes, setChanges] = useState(0);

  // Looking for something means looking everywhere below here.
  const narrowed = text.trim() !== '' || extensions.length > 0 || folderId === null;
  const query: FileQuery = {
    folderId,
    within,
    recursive: narrowed,
    text,
    extensions: [...extensions],
  };
  const today = new Date().toDateString();
  const periods = useMemo(() => periodsOf(new Date(today)), [today]);
  const order: ListOrder = {
    sort: listSort,
    descending: listDescending,
    group: listGroup,
    days: listGroup === 'date' ? periods.map(({ start }) => start) : [],
  };
  const list = useFileList(query, order, revision + changes);
  const changed = useCallback(() => {
    setSelected(new Set());
    setChanges((count) => count + 1);
    onChange();
  }, [onChange]);
  const batch = useBatch(changed);

  const inside = useSubfolders(narrowed ? null : folderId, within, revision + changes);
  const folders = useMemo(
    () => sortFolders(inside ?? [], listSort, listDescending),
    [inside, listSort, listDescending],
  );
  // Both appear together, or the files would jump down when the folders arrive.
  const isLoaded = list.total !== undefined && (narrowed || inside !== undefined);
  const sizes = folders.map(({ size }) => size?.bytes);
  const folderBytes = sizes.every((bytes) => bytes !== undefined)
    ? sizes.reduce((sum, bytes) => sum + bytes, 0)
    : undefined;

  const sections: Section[] = [];
  if (folders.length > 0) {
    sections.push({
      key: 'folders',
      kind: 'folder',
      label: 'Folders',
      count: folders.length,
      bytes: folderBytes,
    });
  }
  if (listGroup === 'none' || list.groups.length === 0) {
    sections.push({
      key: 'files',
      kind: 'file',
      label: folders.length > 0 && list.total ? 'Files' : null,
      count: list.total ?? 0,
      bytes: list.bytes,
    });
  } else {
    for (const group of list.groups) {
      sections.push({
        key: `${listGroup} ${group.key}`,
        kind: 'file',
        label: groupLabel(listGroup, group, { periods, here: title }),
        count: group.files,
        bytes: group.bytes,
      });
    }
  }
  const layout = layOut(sections, closed);
  const toggleSection = ({ key }: Section) =>
    setClosed((known) => {
      const next = new Set(known);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  // biome-ignore lint/correctness/useExhaustiveDependencies: changes on disk can change them.
  useEffect(() => {
    void api.fileTypes(folderId).then(setTypes);
  }, [folderId, revision, changes]);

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
        {heading ?? (
          <h1 className="min-w-0 truncate font-display text-file-name font-strong">{title}</h1>
        )}
        <p role="status" className="grow truncate text-text-2 tabular-nums">
          {isLoaded &&
            [
              ...(folders.length > 0 ? [plural(folders.length, 'folder', 'folders')] : []),
              plural(list.total ?? 0, 'file', 'files'),
              // The size of everything in here, once it is known.
              ...(folderBytes === undefined ? [] : [formatSize(list.bytes + folderBytes)]),
            ].join(', ')}
        </p>
        {viewSwitch}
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
        <OrderMenu acrossFolders={narrowed} />
        {narrowed && (
          <Button icon={Play} disabled={!list.total} onClick={() => onReview(query)}>
            Review these
          </Button>
        )}
      </header>

      {isLoaded && list.total === 0 && folders.length === 0 && (
        <EmptyState icon={SearchX} title={narrowed ? 'No matching files' : 'Nothing here'}>
          {narrowed
            ? 'Try a shorter part of the name, or another type.'
            : 'New files and folders show up here when you open Sorty.'}
        </EmptyState>
      )}
      {isLoaded && layout.count > 0 && (
        <FileTable
          layout={layout}
          folders={folders}
          list={list}
          closed={closed}
          onToggle={toggleSection}
          selected={selected}
          onSelect={setSelected}
          onSelectAll={() => void api.allFileIds(query).then((all) => setSelected(new Set(all)))}
          onOpen={(file) => onReview(query, file.id)}
          onOpenFolder={(folder) => onOpenFolder?.(folder)}
          onUp={() => onUp?.()}
          onTrash={trash}
          showLocation={narrowed}
          showCreated={listSort === 'created'}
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
