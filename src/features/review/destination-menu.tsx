import { FolderInput, FolderPlus } from 'lucide-react';
import type { ReactElement } from 'react';
import { Menu, MenuItem, MenuSeparator } from '@/components/menu';
import type { Destination } from '@/ipc/generated/Destination';

interface DestinationMenuProps {
  trigger: ReactElement;
  /** `null` while the menu is closed. */
  destinations: readonly Destination[] | null;
  onOpen: () => void;
  onClose: () => void;
  onChoose: (destination: Destination) => void;
  onPick: () => void;
}

/** Recent folders, chosen with the number keys, and a way to pick another. */
export function DestinationMenu({
  trigger,
  destinations,
  onOpen,
  onClose,
  onChoose,
  onPick,
}: DestinationMenuProps) {
  return (
    <Menu
      open={destinations !== null}
      onOpenChange={(open) => (open ? onOpen() : onClose())}
      trigger={trigger}
      onKeyDown={(event) => {
        const chosen = destinations?.[Number(event.key) - 1];
        if (!chosen) return;
        event.preventDefault();
        onChoose(chosen);
      }}
    >
      {destinations?.map((destination, index) => (
        <MenuItem
          key={destination.id}
          icon={FolderInput}
          shortcut={String(index + 1)}
          detail={destination.path}
          onSelect={() => onChoose(destination)}
        >
          {destination.name}
        </MenuItem>
      ))}
      {destinations && destinations.length > 0 && <MenuSeparator />}
      <MenuItem icon={FolderPlus} onSelect={onPick}>
        Choose folder…
      </MenuItem>
    </Menu>
  );
}
