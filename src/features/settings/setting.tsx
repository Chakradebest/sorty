import type { ReactNode } from 'react';

interface SettingProps {
  id: string;
  label: string;
  hint?: string;
  children: ReactNode;
}

/** One row: what it is on the left, its control on the right. */
export function Setting({ id, label, hint, children }: SettingProps) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-6 border-b border-line py-3">
      <div className="min-w-0">
        <div id={id}>{label}</div>
        {hint && (
          <div id={`${id}-hint`} className="text-caption text-text-2">
            {hint}
          </div>
        )}
      </div>
      <div className="max-w-2/3 shrink-0">{children}</div>
    </div>
  );
}
