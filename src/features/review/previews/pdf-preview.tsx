import {
  GlobalWorkerOptions,
  getDocument,
  PDFDataRangeTransport,
  type PDFDocumentProxy,
} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';
import { contentUrl } from '@/ipc/client';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { formatCount } from '@/lib/format';
import type { OnDetail, OnTone } from './preview';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Copied next to the app by vite.config.ts. */
const ASSETS = new URL('pdfjs/', document.baseURI).href;

interface PdfPreviewProps {
  file: ReviewFile;
  download: boolean;
  onError: () => void;
  onDetail: OnDetail;
  onTone: OnTone;
}

/** Reads only the parts of the file that the visible pages need. */
class FileRanges extends PDFDataRangeTransport {
  readonly #url: string;
  readonly #onError: () => void;

  constructor(length: number, url: string, onError: () => void) {
    super(length, null);
    this.#url = url;
    this.#onError = onError;
  }

  override requestDataRange(begin: number, end: number): void {
    fetch(this.#url, { headers: { Range: `bytes=${begin}-${end - 1}` } })
      .then(async (response) => {
        if (response.status !== 206) throw new Error(`Status ${response.status}`);
        this.onDataRange(begin, new Uint8Array(await response.arrayBuffer()));
      })
      .catch(this.#onError);
  }
}

/** Pages as pictures. Scripts, forms and links in the document do nothing. */
export default function PdfPreview({ file, download, onError, onDetail, onTone }: PdfPreviewProps) {
  const [pdf, setPdf] = useState<{ document: PDFDocumentProxy; ratio: number }>();

  // biome-ignore lint/correctness/useExhaustiveDependencies: the callbacks are only called.
  useEffect(() => {
    let current = true;
    const task = getDocument({
      range: new FileRanges(file.size, contentUrl(file.id, download), onError),
      disableAutoFetch: true,
      disableStream: true,
      rangeChunkSize: 256 * 1024,
      cMapUrl: `${ASSETS}cmaps/`,
      standardFontDataUrl: `${ASSETS}standard_fonts/`,
      wasmUrl: `${ASSETS}wasm/`,
      enableXfa: false,
    });
    // Without this, a protected document would wait for a password forever.
    task.onPassword = onError;
    task.promise
      .then(async (document) => {
        const { width, height } = (await document.getPage(1)).getViewport({ scale: 1 });
        if (!current) return;
        setPdf({ document, ratio: width / height });
        // Pages are white paper in both themes.
        onTone({ top: 'light', bottom: 'light' });
        onDetail('Pages', formatCount(document.numPages));
      })
      .catch(() => current && onError());
    return () => {
      current = false;
      void task.destroy();
    };
  }, [file.id, file.size, download]);

  if (!pdf) return null;
  return (
    <section
      // biome-ignore lint/a11y/noNoninteractiveTabindex: scrolling needs focus.
      tabIndex={0}
      aria-label={`${file.name}, ${formatCount(pdf.document.numPages)} pages`}
      data-own-input
      className="flex h-full flex-col gap-4 overflow-auto p-6 pb-action-bar"
    >
      {Array.from({ length: pdf.document.numPages }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: pages never change order.
        <Page key={index} pdf={pdf.document} number={index + 1} ratio={pdf.ratio} />
      ))}
    </section>
  );
}

interface PageProps {
  pdf: PDFDocumentProxy;
  number: number;
  /** Of the first page, until this one is known. */
  ratio: number;
}

/** Drawn when it comes near the visible part, and freed when it's far away. */
function Page({ pdf, number, ratio: firstRatio }: PageProps) {
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(firstRatio);

  useEffect(() => {
    if (!holder.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setNear(entry?.isIntersecting ?? false),
      {
        root: holder.current.parentElement,
        rootMargin: '100% 0px',
      },
    );
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = holder.current;
    if (!near || !element) return;
    let stop = () => {};
    let current = true;
    void pdf.getPage(number).then((page) => {
      if (!current) return;
      const natural = page.getViewport({ scale: 1 });
      setRatio(natural.width / natural.height);
      const sharpness = Math.min(window.devicePixelRatio, 2);
      const viewport = page.getViewport({
        scale: (element.clientWidth / natural.width) * sharpness,
      });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.className = 'h-full w-full';
      const drawing = page.render({ canvas, viewport });
      stop = () => {
        drawing.cancel();
        // Gives the memory back at once instead of whenever it's collected.
        canvas.width = 0;
        canvas.remove();
      };
      drawing.promise.then(
        () => current && element.replaceChildren(canvas),
        // Cancelled, or this page is damaged: it stays blank.
        () => {},
      );
    });
    return () => {
      current = false;
      stop();
    };
  }, [near, pdf, number]);

  return (
    <div
      ref={holder}
      className="mx-auto w-full max-w-180 shrink-0 bg-paper shadow-card"
      style={{ aspectRatio: ratio }}
    />
  );
}
