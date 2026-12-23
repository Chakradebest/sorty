import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

export function InlineError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="flex gap-2 text-text-2">
      <CircleAlert
        aria-hidden
        size={16}
        strokeWidth={1.5}
        className="mt-0.5 shrink-0 text-trash forced-colors:text-system-text"
      />
      {children}
    </p>
  );
}
