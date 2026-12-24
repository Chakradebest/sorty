import {
  CircleQuestionMark,
  Clock,
  Component,
  Copy,
  Folder as FolderIcon,
  FolderX,
  History,
  Plus,
  Search,
  Settings,
  Workflow,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Flow } from '@/components/flow';
import { FolderColorMenu } from '@/components/folder-color-menu';
import { Glass } from '@/components/glass';
import { SidebarItem } from '@/components/sidebar-item';
import { TextField } from '@/components/text-field';
import type { Path } from '@/features/folders/place';
import { inOrder } from '@/features/folders/sidebar-order';
import type { FoldersState } from '@/features/folders/use-folders';
import type { FileQuery } from '@/ipc/generated/FileQuery';
import { formatCount } from '@/lib/format';
import { usePreferences } from '@/lib/preferences';

export type View =
  /** One by one, or as a list. `path` leads to a folder inside it. */
  | { screen: 'folder' | 'files'; id: number; path?: Path }
  | { screen: 'set'; title: string; query: FileQuery; startAt?: number | undefined; back: View }
  | {
      screen:
        | 'start'
        | 'search'
        | 'later'
        | 'duplicates'
        | 'rules'
        | 'activity'
        | 'help'
        | 'settings'
        | 'gallery';
    };

interface SidebarProps {
  view: View;
  folders: FoldersState;
  search: string;
  onSearch: (text: string) => void;
  onViewChange: (view: View) => void;
  onAddFolder: () => void;
}

export function Sidebar({
  view,
  folders,
  search,
  onSearch,
  onViewChange,
  onAddFolder,
}: SidebarProps) {
  const searchField = useRef<HTMLInputElement>(null);
  // The compact sidebar has a field beside it while it is in use.
  const [searching, setSearching] = useState(false);
  const { sidebar, folderColors, folderOrder } = usePreferences();
  const compact = sidebar === 'rail';
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (!event.ctrlKey || event.key.toLowerCase() !== 'f') return;
      event.preventDefault();
      setSearching(true);
      searchField.current?.select();
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
  const later = folders.list.reduce((sum, folder) => sum + folder.later, 0);
  const field = (
    <TextField
      ref={searchField}
      type="search"
      label="Search files"
      hideLabel
      autoFocus={searching}
      icon={Search}
      placeholder="Search"
      value={search}
      onChange={({ target }) => onSearch(target.value)}
      onBlur={() => setSearching(false)}
      onKeyDown={({ key, currentTarget }) => key === 'Escape' && currentTarget.blur()}
    />
  );
  const line = compact && <div aria-hidden className="mx-auto h-px w-6 shrink-0 bg-line" />;
  return (
    <div className="relative z-20 flex shrink-0">
      <Glass part="sidebar" panel material="frosted" className="app-sidebar flex shrink-0">
        <nav aria-label="Main" className="flex">
          <Flow
            axis="y"
            selected={`${view.screen} ${'id' in view ? view.id : ''} ${folders.list.length} ${compact} ${folderOrder}`}
            className={`nav-list flex shrink-0 flex-col overflow-x-hidden overflow-y-auto px-2 pt-1 pb-2 ${compact ? 'w-15 gap-2' : 'w-sidebar gap-6'}`}
          >
            {compact ? (
              <SidebarItem
                compact
                icon={Search}
                label="Search"
                selected={view.screen === 'search'}
                onSelect={() => setSearching(true)}
              />
            ) : (
              field
            )}
            {line}
            <section aria-labelledby="folders-heading" className="flex flex-col gap-0.5">
              <h2
                id="folders-heading"
                className={compact ? 'sr-only' : 'px-3 pb-1 text-caption text-text-2'}
              >
                Folders
              </h2>
              {inOrder(folders.list, folderOrder).map((folder) => {
                const count = folders.scans.get(folder.id) ?? folder.pending;
                return (
                  <FolderColorMenu key={folder.id} path={folder.path} name={folder.name}>
                    <SidebarItem
                      compact={compact}
                      icon={folder.available ? FolderIcon : FolderX}
                      label={folder.name}
                      initial={[...folder.name][0]?.toUpperCase()}
                      color={folderColors[folder.path]}
                      selected={
                        (view.screen === 'folder' || view.screen === 'files') &&
                        view.id === folder.id
                      }
                      onSelect={() => onViewChange({ screen: 'folder', id: folder.id })}
                      {...(folder.available && {
                        detail: {
                          text: formatCount(count),
                          label: `${formatCount(count)} to review`,
                        },
                      })}
                    />
                  </FolderColorMenu>
                );
              })}
              <SidebarItem
                compact={compact}
                icon={Plus}
                label="Add folder"
                isPlace={false}
                selected={false}
                onSelect={onAddFolder}
              />
            </section>
            {line}
            <div className="mb-auto flex flex-col gap-0.5">
              <SidebarItem
                compact={compact}
                icon={Clock}
                label="Later"
                selected={view.screen === 'later'}
                onSelect={() => onViewChange({ screen: 'later' })}
                {...(later > 0 && {
                  detail: { text: formatCount(later), label: `${formatCount(later)} set aside` },
                })}
              />
              <SidebarItem
                compact={compact}
                icon={Copy}
                label="Duplicates"
                selected={view.screen === 'duplicates'}
                onSelect={() => onViewChange({ screen: 'duplicates' })}
              />
              <SidebarItem
                compact={compact}
                icon={Workflow}
                label="Rules"
                selected={view.screen === 'rules'}
                onSelect={() => onViewChange({ screen: 'rules' })}
              />
              <SidebarItem
                compact={compact}
                icon={History}
                label="Activity"
                selected={view.screen === 'activity'}
                onSelect={() => onViewChange({ screen: 'activity' })}
              />
            </div>
            <div className="flex flex-col gap-0.5">
              {import.meta.env.DEV && (
                <SidebarItem
                  compact={compact}
                  icon={Component}
                  label="Components"
                  selected={view.screen === 'gallery'}
                  onSelect={() => onViewChange({ screen: 'gallery' })}
                />
              )}
              <SidebarItem
                compact={compact}
                icon={CircleQuestionMark}
                label="Help"
                selected={view.screen === 'help'}
                onSelect={() => onViewChange({ screen: 'help' })}
              />
              <SidebarItem
                compact={compact}
                icon={Settings}
                label="Settings"
                selected={view.screen === 'settings'}
                onSelect={() => onViewChange({ screen: 'settings' })}
              />
            </div>
          </Flow>
        </nav>
      </Glass>
      {compact && searching && (
        <Glass
          part="menus"
          material="frosted"
          className="pop search-pop !absolute top-2 left-full z-50 ml-1 w-72 rounded-full p-1.5"
        >
          {field}
        </Glass>
      )}
    </div>
  );
}
