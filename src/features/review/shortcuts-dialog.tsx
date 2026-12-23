import { Modal } from '@/components/modal';
import { system } from '@/lib/system';

const shortcuts = [
  ['Keep', '→', 'K'],
  ['Later', '←', 'L'],
  ['Skip', '↑', 'S'],
  ['Move to a folder below', '1 to 9'],
  ['Move to the suggested folder', 'Enter'],
  ['Choose where to move', 'M'],
  [`Move to ${system.trash}`, 'Delete'],
  ['Rename', 'F2'],
  ['Undo', 'Ctrl+Z'],
  ['Redo', 'Ctrl+Y'],
  ['Play or pause', 'Space'],
  ['Show or hide details', 'I'],
  ['Show this list', '?'],
  ['Help', 'F1'],
] as const;

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title="Keyboard shortcuts">
      <dl className="mt-2">
        {shortcuts.map(([action, ...keys]) => (
          <div key={action} className="flex justify-between gap-4 border-b border-line py-2">
            <dt>{action}</dt>
            <dd className="flex gap-2">
              {keys.map((key) => (
                <kbd key={key} className="font-text text-text-2">
                  {key}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-text-2">
        You can also drag a file right to keep it, left for later, up to skip it, or down into a
        folder.
      </p>
    </Modal>
  );
}
