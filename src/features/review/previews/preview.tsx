import { CloudDownload } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { Button } from '@/components/button';
import { contentUrl } from '@/ipc/client';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { MediaPreview } from './media-preview';
import { PhotoPreview } from './photo-preview';
import { isPhoto } from './photos';
import { Picture } from './picture';
import { TextPreview } from './text-preview';
import type { Tones } from './tone';

// Written out, because only then is the reader left out of the light version.
const PdfPreview = import.meta.env.MODE === 'light' ? null : lazy(() => import('./pdf-preview'));

/** Facts that only become known once the file is shown, such as dimensions. */
export type OnDetail = (label: string, value: string) => void;
/** Tells the glass above the preview what it covers. */
export type OnTone = (tones: Tones) => void;

interface PreviewProps {
  file: ReviewFile;
  onDetail: OnDetail;
  onTone: OnTone;
}

/** Mount with the file's id as key: a new file starts from scratch. */
export function Preview({ file, onDetail, onTone }: PreviewProps) {
  const [download, setDownload] = useState(false);
  const [failed, setFailed] = useState(false);
  const fail = () => setFailed(true);

  if (file.onlineOnly && !download && file.kind !== 'other') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 pb-action-bar">
        <div className="min-h-0 shrink">
          <Picture file={file} />
        </div>
        <Button icon={CloudDownload} onClick={() => setDownload(true)}>
          Download and preview
        </Button>
        <p className="text-caption text-text-2">This file is online only.</p>
      </div>
    );
  }
  if (failed || file.kind === 'other') return <Picture file={file} padded />;

  switch (file.kind) {
    case 'image':
      if (isPhoto(file)) {
        return (
          <PhotoPreview
            file={file}
            download={download}
            onError={fail}
            onDetail={onDetail}
            onTone={onTone}
          />
        );
      }
      return (
        <img
          src={contentUrl(file.id, download)}
          alt=""
          draggable={false}
          onError={fail}
          onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) =>
            // An SVG has no size of its own; it would show how large it happens to be drawn.
            naturalWidth > 0 &&
            !/\.svg$/i.test(file.name) &&
            onDetail('Dimensions', `${naturalWidth} × ${naturalHeight}`)
          }
          className="h-full w-full object-contain p-4"
        />
      );
    case 'video':
    case 'audio':
      return <MediaPreview file={file} download={download} onError={fail} onDetail={onDetail} />;
    case 'text':
      return <TextPreview file={file} download={download} onError={fail} />;
    case 'pdf':
      if (!PdfPreview) return <Picture file={file} padded />;
      return (
        <Suspense>
          <PdfPreview
            file={file}
            download={download}
            onError={fail}
            onDetail={onDetail}
            onTone={onTone}
          />
        </Suspense>
      );
  }
}
