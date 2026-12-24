import { formatSize } from '@/lib/format';
import type { SizedFolder } from './use-subfolders';

/** How much room a folder takes up, or a sign that it's still being measured. */
export function sizeText({ size }: SizedFolder): string | undefined {
  if (!size) return undefined;
  return size.complete ? formatSize(size.bytes) : `Over ${formatSize(size.bytes)}`;
}

export function FolderSizeText({ folder }: { folder: SizedFolder }) {
  return (
    sizeText(folder) ?? (
      <span className="measuring">
        <span className="sr-only">Measuring</span>
      </span>
    )
  );
}
