import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <div className="m-auto flex max-w-88 flex-col items-center gap-2 p-6 text-center">
      <Icon aria-hidden size={32} strokeWidth={1.25} className="mb-2 text-text-3" />
      <h1 className="font-display text-title font-strong text-balance">{title}</h1>
      <p className="text-text-2 text-pretty">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
