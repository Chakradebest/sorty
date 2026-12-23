import { Glass } from '@/components/glass';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { formatDateTime, formatSize } from '@/lib/format';

interface DetailsPanelProps {
  file: ReviewFile;
  /** Found out by the preview, such as dimensions or length. */
  extra: ReadonlyMap<string, string>;
}

export function DetailsPanel({ file, extra }: DetailsPanelProps) {
  const rows = [
    ['Type', file.typeName],
    ['Size', formatSize(file.size)],
    ...extra,
    ['Modified', formatDateTime(file.modifiedAt)],
    ['Created', formatDateTime(file.createdAt)],
    ['Location', file.location],
    ...(file.onlineOnly ? [['Availability', 'Online only']] : []),
  ];
  return (
    <Glass
      part="details"
      panel
      material="frosted"
      role="complementary"
      aria-label="Details"
      className="app-details w-details shrink-0 overflow-y-auto py-2 pr-6 narrow:absolute narrow:inset-y-0 narrow:right-0 narrow:z-20 narrow:border-l narrow:border-line narrow:bg-surface narrow:p-6"
    >
      <dl className="flex flex-col gap-3">
        <div>
          <dt className="text-caption text-text-2">Name</dt>
          <dd className="break-words select-text">{file.name}</dd>
        </div>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-caption text-text-2">{label}</dt>
            <dd className="break-words tabular-nums select-text">{value}</dd>
          </div>
        ))}
      </dl>
    </Glass>
  );
}
