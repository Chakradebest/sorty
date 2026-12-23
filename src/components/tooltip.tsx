import { Tooltip as Radix } from 'radix-ui';
import type { ReactElement } from 'react';
import { Glass } from './glass';

interface TooltipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'right';
  children: ReactElement;
}

export const TooltipProvider = Radix.Provider;

export function Tooltip({ label, shortcut, side = 'top', children }: TooltipProps) {
  return (
    <Radix.Root>
      <Radix.Trigger asChild>{children}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content side={side} sideOffset={6} collisionPadding={8} asChild>
          <Glass
            part="menus"
            material="frosted"
            className="pop z-50 flex gap-2 rounded-control px-2.5 py-1 text-caption [--pop-origin:var(--radix-tooltip-content-transform-origin)]"
          >
            {label}
            {shortcut && <kbd className="font-text text-text-2">{shortcut}</kbd>}
          </Glass>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
