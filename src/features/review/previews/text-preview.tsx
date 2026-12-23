import { useEffect, useState } from 'react';
import { api } from '@/ipc/client';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import type { TextPreview as Preview } from '@/ipc/generated/TextPreview';

interface TextPreviewProps {
  file: ReviewFile;
  download: boolean;
  onError: () => void;
}

/** Always plain text: web pages and scripts show their source. */
export function TextPreview({ file, download, onError }: TextPreviewProps) {
  const [preview, setPreview] = useState<Preview>();

  // biome-ignore lint/correctness/useExhaustiveDependencies: onError is only called.
  useEffect(() => {
    let current = true;
    api.textPreview(file.id, download).then(
      (result) => {
        if (!current) return;
        if (result) setPreview(result);
        else onError();
      },
      () => current && onError(),
    );
    return () => {
      current = false;
    };
  }, [file.id, download]);

  if (!preview) return null;
  if (preview.text === '') {
    return (
      <p className="flex h-full items-center justify-center text-text-2">This file is empty.</p>
    );
  }
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: scrolling needs focus.
    <section tabIndex={0} aria-label="Contents" data-own-input className="h-full overflow-auto">
      <pre className="w-fit min-w-full p-6 pb-action-bar font-mono text-mono">{preview.text}</pre>
      {preview.truncated && (
        <p className="sticky left-0 px-6 pb-action-bar text-caption text-text-2">
          Only the beginning is shown.
        </p>
      )}
    </section>
  );
}
