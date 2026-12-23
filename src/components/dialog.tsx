import { AlertDialog as Radix } from 'radix-ui';
import { type ReactNode, useRef } from 'react';
import { Button } from './button';
import { Glass } from './glass';
import { modalStyles } from './modal';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  /** Names the action, for example "Move 12 files to Recycle Bin". */
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => void;
}

/** Asks before something that needs a decision. Cancel has the initial focus. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  children,
  confirmLabel,
  tone = 'primary',
  onConfirm,
}: ConfirmDialogProps) {
  // Dialogs open from shortcuts as well as buttons, so there is no fixed
  // trigger. Focus goes back to whatever had it.
  const opener = useRef<Element | null>(null);

  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Portal>
        <Radix.Overlay className={modalStyles.overlay} />
        <Radix.Content
          onOpenAutoFocus={() => {
            opener.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener.current instanceof HTMLElement) opener.current.focus();
          }}
          asChild
        >
          <Glass part="dialogs" material="frosted" className={modalStyles.content}>
            <Radix.Title className={modalStyles.title}>{title}</Radix.Title>
            <Radix.Description className="text-text-2">{children}</Radix.Description>
            <div className="mt-4 flex justify-end gap-2">
              <Radix.Cancel asChild>
                <Button>Cancel</Button>
              </Radix.Cancel>
              <Radix.Action asChild>
                <Button tone={tone} onClick={onConfirm}>
                  {confirmLabel}
                </Button>
              </Radix.Action>
            </div>
          </Glass>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
