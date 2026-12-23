import { ContextMenu as Radix } from 'radix-ui';
import type { ReactElement } from 'react';
import { setPreferences, usePreferences } from '@/lib/preferences';
import { ColorChoice } from './color-choice';
import { Glass } from './glass';

/** The color given to one folder, or undefined. */
export function useFolderColor(path: string): string | undefined {
  return usePreferences().folderColors[path];
}

/** Right-click a folder to give it a color of its own, here and wherever it appears. */
export function FolderColorMenu({
  path,
  name,
  children,
}: {
  path: string;
  name: string;
  children: ReactElement;
}) {
  const { folderColors } = usePreferences();
  const choose = (color: string | null) => {
    const { [path]: _, ...others } = folderColors;
    setPreferences({ folderColors: color === null ? others : { ...others, [path]: color } });
  };
  return (
    <Radix.Root>
      <Radix.Trigger asChild>{children}</Radix.Trigger>
      <Radix.Portal>
        <Radix.Content collisionPadding={8} asChild>
          <Glass
            part="menus"
            material="frosted"
            className="pop z-50 flex w-60 flex-col gap-2 rounded-card p-3 [--pop-origin:var(--radix-context-menu-content-transform-origin)]"
          >
            <span className="truncate text-caption text-text-2">Color of {name}</span>
            <ColorChoice
              aria-label={`Color of ${name}`}
              resetLabel="Same as other folders"
              value={folderColors[path] ?? null}
              onChange={choose}
            />
          </Glass>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
