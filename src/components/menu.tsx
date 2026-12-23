import type { LucideIcon } from 'lucide-react';
import { DropdownMenu as Radix } from 'radix-ui';
import type { KeyboardEventHandler, ReactElement, ReactNode } from 'react';
import { playGlass } from '@/lib/glass-sounds';
import { Glass } from './glass';

interface MenuProps {
  trigger: ReactElement;
  /** Leave out to let the menu manage itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'end';
  onKeyDown?: KeyboardEventHandler;
  children: ReactNode;
}

export function Menu({
  trigger,
  open,
  onOpenChange,
  align = 'start',
  onKeyDown,
  children,
}: MenuProps) {
  return (
    <Radix.Root
      {...(open !== undefined && { open })}
      onOpenChange={(next) => {
        if (next) playGlass('open');
        onOpenChange?.(next);
      }}
    >
      <Radix.Trigger asChild>{trigger}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content
          align={align}
          onKeyDown={onKeyDown}
          sideOffset={4}
          collisionPadding={8}
          asChild
        >
          <Glass
            part="menus"
            material="frosted"
            className="pop z-50 max-w-88 min-w-48 rounded-card p-1.5 [--pop-origin:var(--radix-dropdown-menu-content-transform-origin)]"
          >
            {children}
          </Glass>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}

interface MenuItemProps {
  icon?: LucideIcon;
  shortcut?: string;
  /** A second line, such as a folder's path. */
  detail?: string;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}

export function MenuItem({
  icon: Icon,
  shortcut,
  detail,
  disabled = false,
  onSelect,
  children,
}: MenuItemProps) {
  return (
    <Radix.Item
      disabled={disabled}
      onSelect={onSelect}
      className="flex min-h-control items-center gap-2 rounded-control px-2 py-1 outline-none data-disabled:opacity-40 data-highlighted:bg-hover"
    >
      {Icon && <Icon aria-hidden size={16} strokeWidth={1.5} className="shrink-0" />}
      <span className="min-w-0 grow">
        <span className="block truncate">{children}</span>
        {detail && <span className="block truncate text-caption text-text-2">{detail}</span>}
      </span>
      {shortcut && <kbd className="font-text text-caption text-text-2">{shortcut}</kbd>}
    </Radix.Item>
  );
}

export function MenuSeparator() {
  return <Radix.Separator className="mx-2 my-1 h-px bg-line" />;
}
