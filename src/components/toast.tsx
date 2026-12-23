import { X } from 'lucide-react';
import { Toast as Radix } from 'radix-ui';
import { createContext, type ReactNode, use, useRef, useState } from 'react';
import { Glass } from './glass';

/** Long enough to read the message and reach for Undo. Hover and focus pause it. */
const DURATION = 8000;

interface ToastMessage {
  text: string;
  action?: { label: string; run: () => void };
}

interface Toaster {
  show: (message: ToastMessage) => void;
  /** Removes a message whose action no longer applies. */
  clear: () => void;
}

const ToastContext = createContext<Toaster | null>(null);

export function useToast(): Toaster {
  const toaster = use(ToastContext);
  if (!toaster) throw new Error('useToast needs a ToastProvider above it');
  return toaster;
}

/** Shows one message at a time. A new one replaces the last. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<(ToastMessage & { id: number }) | null>(null);
  const lastId = useRef(0);
  const [toaster] = useState<Toaster>(() => ({
    show: (message) => {
      lastId.current += 1;
      setCurrent({ ...message, id: lastId.current });
    },
    clear: () => setCurrent(null),
  }));

  return (
    <ToastContext value={toaster}>
      <Radix.Provider duration={DURATION} swipeDirection="down" label="Notification">
        {children}
        {current && (
          <Radix.Root key={current.id} onOpenChange={(open) => !open && setCurrent(null)}>
            <Glass
              part="messages"
              className="flex items-center gap-2 min-h-12 rounded-full py-1.5 pr-2 pl-5 transition-[opacity,transform] duration-quick ease-out motion-safe:starting:translate-y-2 starting:opacity-0"
            >
              <Radix.Title className="mr-2 min-w-0 break-words">{current.text}</Radix.Title>
              {current.action && (
                <Radix.Action
                  altText={current.action.label}
                  onClick={current.action.run}
                  className="h-control rounded-full px-3 font-strong hover:bg-hover active:bg-pressed"
                >
                  {current.action.label}
                </Radix.Action>
              )}
              <Radix.Close
                aria-label="Dismiss"
                className="inline-flex size-control items-center justify-center rounded-full hover:bg-hover active:bg-pressed"
              >
                <X aria-hidden size={16} strokeWidth={1.5} />
              </Radix.Close>
            </Glass>
          </Radix.Root>
        )}
        <Radix.Viewport className="fixed right-6 bottom-6 z-30 flex w-fit max-w-[calc(100%-3rem)] flex-col outline-none" />
      </Radix.Provider>
    </ToastContext>
  );
}
