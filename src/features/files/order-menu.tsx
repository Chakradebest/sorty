import { ArrowDownUp } from 'lucide-react';
import { Button } from '@/components/button';
import { Menu, MenuChoice, MenuSeparator } from '@/components/menu';
import type { GroupBy } from '@/ipc/generated/GroupBy';
import type { SortBy } from '@/ipc/generated/SortBy';
import { setPreferences, usePreferences } from '@/lib/preferences';

const sorts: readonly { value: SortBy; label: string }[] = [
  { value: 'modified', label: 'Date modified' },
  { value: 'created', label: 'Date created' },
  { value: 'name', label: 'Name' },
  { value: 'size', label: 'Size' },
  { value: 'type', label: 'Type' },
];
const groups: readonly { value: GroupBy; label: string }[] = [
  { value: 'none', label: 'Nothing' },
  { value: 'kind', label: 'Kind' },
  { value: 'date', label: 'Date' },
  { value: 'size', label: 'Size' },
  { value: 'name', label: 'First letter' },
  { value: 'type', label: 'Type' },
  { value: 'status', label: 'Decision' },
];
const byFolder = { value: 'folder', label: 'Folder' } as const;

/** What "ascending" means depends on what is sorted. */
const directions: Record<SortBy, readonly [ascending: string, descending: string]> = {
  modified: ['Oldest first', 'Newest first'],
  created: ['Oldest first', 'Newest first'],
  name: ['A to Z', 'Z to A'],
  size: ['Smallest first', 'Largest first'],
  type: ['A to Z', 'Z to A'],
};

/** Sorting and grouping of every list. The choice is kept for next time. */
export function OrderMenu({ acrossFolders }: { acrossFolders: boolean }) {
  const { listSort, listDescending, listGroup } = usePreferences();
  const [ascending, descending] = directions[listSort];
  const group = groups.find(({ value }) => value === listGroup) ?? byFolder;
  return (
    <Menu
      align="end"
      trigger={
        <Button icon={ArrowDownUp}>
          {sorts.find(({ value }) => value === listSort)?.label}
          {listGroup !== 'none' && ` · ${group.label}`}
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-x-2">
        <div>
          <MenuChoice
            label="Sort by"
            value={listSort}
            options={sorts}
            onChange={(sort) =>
              // Names start at A and the rest with the newest or largest, until changed.
              setPreferences({
                listSort: sort,
                listDescending: sort !== 'name' && sort !== 'type',
              })
            }
          />
          <MenuSeparator />
          <MenuChoice
            label="Order"
            value={listDescending ? 'down' : 'up'}
            options={[
              { value: 'up', label: ascending },
              { value: 'down', label: descending },
            ]}
            onChange={(direction) => setPreferences({ listDescending: direction === 'down' })}
          />
        </div>
        <MenuChoice
          label="Group by"
          value={listGroup}
          // Without subfolders, all files are in the same one.
          options={acrossFolders || listGroup === 'folder' ? [...groups, byFolder] : groups}
          onChange={(next) => setPreferences({ listGroup: next })}
        />
      </div>
    </Menu>
  );
}
