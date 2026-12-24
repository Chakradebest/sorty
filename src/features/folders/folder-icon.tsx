import type { CSSProperties } from 'react';
import { useFolderColor } from '@/components/folder-color-menu';

/** A folder in its own color, or the one all folders have. */
export function FolderPicture({ path, small = false }: { path: string; small?: boolean }) {
  const color = useFolderColor(path);
  return (
    <span
      aria-hidden
      data-small={small}
      style={{ '--folder': color } as CSSProperties}
      className="pocket-folder data-[small=true]:scale-75"
    >
      <span className="pocket-flap" />
    </span>
  );
}
