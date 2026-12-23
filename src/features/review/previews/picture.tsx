import { File } from 'lucide-react';
import { useState } from 'react';
import { pictureUrl } from '@/ipc/client';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';

/** Windows' thumbnail of a file, or the icon of its type. */
export function Picture({ file, padded }: { file: ReviewFile; padded?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      className={`flex h-full w-full items-center justify-center p-4 ${padded ? 'pb-action-bar' : ''}`}
    >
      {failed ? (
        <File aria-hidden size={64} strokeWidth={1} className="text-text-3" />
      ) : (
        <img
          src={pictureUrl(file.id)}
          alt=""
          draggable={false}
          onError={() => setFailed(true)}
          // Icons are drawn at twice their size on purpose, for sharp screens.
          className="max-h-full max-w-full object-contain"
          style={{ zoom: 1 / Math.max(window.devicePixelRatio, 1) }}
        />
      )}
    </div>
  );
}
