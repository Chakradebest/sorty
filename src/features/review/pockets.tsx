import { FolderPlus } from 'lucide-react';
import { type CSSProperties, useCallback, useEffect, useState } from 'react';
import { FolderColorMenu } from '@/components/folder-color-menu';
import { Glass } from '@/components/glass';
import { api } from '@/ipc/client';
import type { Destination } from '@/ipc/generated/Destination';
import { usePreferences } from '@/lib/preferences';

/** As many as there are number keys. */
const MOST = 9;

/**
 * Folders within reach. They keep their places while files are sorted, unlike the
 * list of recent ones, so a number always means the same folder.
 */
export function usePockets() {
  const [pockets, setPockets] = useState<readonly Destination[]>([]);
  const refresh = useCallback(async () => {
    const recent = await api.recentDestinations().catch(() => null);
    if (!recent) return;
    setPockets((shown) => {
      const kept = shown.flatMap(({ id }) => recent.find((folder) => folder.id === id) ?? []);
      const added = recent.filter((folder) => !kept.some(({ id }) => id === folder.id));
      return [...kept, ...added].slice(0, MOST);
    });
  }, []);
  useEffect(() => void refresh(), [refresh]);
  return { pockets, refresh };
}

interface PocketsProps {
  pockets: readonly Destination[];
  /** Files sent to each, since the folder was opened. */
  counts: ReadonlyMap<number, number>;
  /** A dragged file is over this one. */
  open: number | null;
  /** Where files like this one usually go. */
  suggested: number | null;
  onSend: (destination: Destination) => void;
  onAdd: () => void;
}

/** A row of folders to throw files into, by dragging, clicking or number key. */
export function Pockets({ pockets, counts, open, suggested, onSend, onAdd }: PocketsProps) {
  const { folderColors } = usePreferences();
  return (
    <Glass
      part="pockets"
      panel
      material="frosted"
      role="toolbar"
      aria-label="Move to"
      className="pocket-tray mt-3 flex gap-2 overflow-x-auto px-1 pt-1 pb-1"
    >
      {pockets.map((folder, index) => {
        const count = counts.get(folder.id) ?? 0;
        const isSuggested = suggested === folder.id;
        return (
          <FolderColorMenu key={folder.id} path={folder.path} name={folder.name}>
            <button
              type="button"
              data-liquid
              data-pocket={folder.id}
              data-open={open === folder.id}
              data-suggested={isSuggested}
              title={folder.path}
              aria-keyshortcuts={`${index + 1}`}
              onClick={() => onSend(folder)}
              style={{ '--folder': folderColors[folder.path] } as CSSProperties}
              className="pocket group/pocket"
            >
              <span aria-hidden className="pocket-folder">
                <span className="pocket-flap" />
              </span>
              <span className="min-w-0 text-left">
                <span className="block truncate font-strong">{folder.name}</span>
                <span className="block truncate text-caption text-text-2 tabular-nums">
                  {isSuggested ? `Press Enter or ${index + 1}` : `Press ${index + 1}`}
                  {count > 0 && `, ${count} added`}
                </span>
              </span>
            </button>
          </FolderColorMenu>
        );
      })}
      <button type="button" data-liquid onClick={onAdd} className="pocket">
        <FolderPlus aria-hidden size={20} strokeWidth={1.5} className="shrink-0 text-text-2" />
        <span className="whitespace-nowrap">
          {pockets.length === 0 ? 'Add a folder to sort into' : 'Add'}
        </span>
      </button>
    </Glass>
  );
}

/** The pocket under the pointer, with some room around it for quick throws. */
export function pocketAt({ x, y }: { x: number; y: number }): number | null {
  const REACH = 14;
  for (const pocket of document.querySelectorAll<HTMLElement>('[data-pocket]')) {
    const box = pocket.getBoundingClientRect();
    const isInside =
      x > box.left - REACH / 2 &&
      x < box.right + REACH / 2 &&
      y > box.top - REACH &&
      y < box.bottom + REACH * 2;
    if (isInside) return Number(pocket.dataset.pocket);
  }
  return null;
}
