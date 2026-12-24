import { FolderColorMenu } from '@/components/folder-color-menu';
import { formatCount } from '@/lib/format';
import { usePreferences } from '@/lib/preferences';
import { FolderPicture } from './folder-icon';
import { FolderSizeText } from './folder-size';
import type { Place } from './place';
import { sortFolders, useSubfolders } from './use-subfolders';

interface FolderStripProps {
  folderId: number;
  within: string;
  revision: number;
  onOpen: (place: Place) => void;
}

/** The folders inside the one being gone through, each with its size. */
export function FolderStrip({ folderId, within, revision, onOpen }: FolderStripProps) {
  const { listSort, listDescending } = usePreferences();
  const folders = useSubfolders(folderId, within, revision);
  if (!folders || folders.length === 0) return null;
  return (
    <ul
      aria-label="Folders in here"
      // A mouse wheel only goes up and down.
      onWheel={(event) => {
        if (event.deltaX === 0) event.currentTarget.scrollLeft += event.deltaY;
      }}
      className="folder-strip flex shrink-0 gap-2 overflow-x-auto px-6 pt-3"
    >
      {sortFolders(folders, listSort, listDescending).map((folder) => (
        <li key={folder.key} className="shrink-0">
          <FolderColorMenu path={folder.path} name={folder.name}>
            <button
              type="button"
              data-liquid
              aria-label={`Open ${folder.name}`}
              aria-describedby={`strip-${folder.key}`}
              onClick={() => onOpen(folder)}
              className="folder-chip flex h-11 items-center gap-2 rounded-control border border-line px-3 text-left hover:bg-hover active:bg-pressed"
            >
              <FolderPicture path={folder.path} small />
              <span className="min-w-0">
                <span className="block max-w-44 truncate leading-tight">{folder.name}</span>
                <span
                  id={`strip-${folder.key}`}
                  className="flex gap-1 text-caption leading-tight text-text-2 tabular-nums"
                >
                  <FolderSizeText folder={folder} />
                  {folder.pending > 0 && <span>· {formatCount(folder.pending)} to review</span>}
                </span>
              </span>
            </button>
          </FolderColorMenu>
        </li>
      ))}
    </ul>
  );
}
