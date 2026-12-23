import { Dialog as Radix } from 'radix-ui';
import type { ReactNode } from 'react';
import { Glass } from './glass';

/** Shared with ConfirmDialog, so every dialog looks the same. */
export const modalStyles = {
  overlay: 'fade fixed inset-0 z-40 bg-scrim',
  content:
    'pop fixed inset-0 z-50 m-auto flex h-fit w-112 max-w-[calc(100%-3rem)] flex-col gap-2 rounded-card p-6',
  title: 'font-display text-title font-strong break-words',
};

interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Focuses something other than the first control. */
  onOpenFocus?: () => void;
  children: ReactNode;
}

/** A dialog that can be left without deciding anything. */
export function Modal({ open, onOpenChange, title, onOpenFocus, children }: ModalProps) {
  return (
    <Radix.Root open={open} onOpenChange={onOpenChange}>
      <Radix.Portal>
        <Radix.Overlay className={modalStyles.overlay} />
        <Radix.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            if (!onOpenFocus) return;
            event.preventDefault();
            onOpenFocus();
          }}
          asChild
        >
          <Glass part="dialogs" material="frosted" className={modalStyles.content}>
            <Radix.Title className={modalStyles.title}>{title}</Radix.Title>
            {children}
          </Glass>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
