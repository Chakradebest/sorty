import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Tooltip } from './tooltip';

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children' | 'aria-label'> {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
}

export function IconButton({ icon: Icon, label, shortcut, ...props }: IconButtonProps) {
  return (
    <Tooltip label={label} {...(shortcut !== undefined && { shortcut })}>
      <button
        type="button"
        aria-label={label}
        data-liquid
        className="icon-control inline-flex size-control shrink-0 items-center justify-center rounded-control transition-colors duration-instant enabled:hover:bg-hover enabled:active:bg-pressed disabled:opacity-40 aria-pressed:bg-hover"
        {...props}
      >
        <Icon aria-hidden size={16} strokeWidth={1.5} />
      </button>
    </Tooltip>
  );
}
