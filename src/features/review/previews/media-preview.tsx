import type { SyntheticEvent } from 'react';
import { contentUrl } from '@/ipc/client';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { formatDuration } from '@/lib/format';
import { Picture } from './picture';
import type { OnDetail } from './preview';

interface MediaPreviewProps {
  file: ReviewFile;
  download: boolean;
  onError: () => void;
  onDetail: OnDetail;
}

/** Never plays by itself. While the player has focus, it gets the arrow keys. */
export function MediaPreview({ file, download, onError, onDetail }: MediaPreviewProps) {
  const shared = {
    src: contentUrl(file.id, download),
    controls: true,
    preload: 'metadata',
    controlsList: 'nodownload noremoteplayback',
    'data-own-input': true,
    'aria-label': file.name,
    onError,
    onLoadedMetadata: ({ currentTarget: media }: SyntheticEvent<HTMLMediaElement>) => {
      if (Number.isFinite(media.duration)) onDetail('Length', formatDuration(media.duration));
      if (media instanceof HTMLVideoElement && media.videoWidth > 0) {
        onDetail('Dimensions', `${media.videoWidth} × ${media.videoHeight}`);
      }
    },
  } as const;

  if (file.kind === 'video') {
    return (
      <div className="h-full p-4 pb-action-bar">
        <video {...shared} disablePictureInPicture className="h-full w-full rounded-control" />
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 p-4 pb-action-bar">
      <div className="min-h-0 shrink">
        <Picture file={file} />
      </div>
      <audio {...shared} className="w-96 max-w-full" />
    </div>
  );
}
