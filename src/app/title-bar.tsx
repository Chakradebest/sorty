import type { ReactNode } from 'react';
import { isLight } from '@/lib/edition';
import { isWindows } from '@/lib/system';
import { appWindow, useMaximizeButtonState, useMaximized, useWindowFocused } from '@/lib/window';
import { iconUrl } from '@/themes/icons';
import { useIcon } from '@/themes/use-icon';

/** Height and button width are mirrored in src-tauri/src/window.rs. */
export function TitleBar() {
  const maximized = useMaximized();
  const maximizeButton = useMaximizeButtonState();
  const focused = useWindowFocused();
  const icon = useIcon();

  // Elsewhere the window has the system's own title bar.
  if (appWindow && !isWindows) return null;
  return (
    <header
      className={`app-title-bar flex h-title-bar shrink-0 ${focused ? 'text-text-2' : 'text-text-3'}`}
    >
      <div className="drag-region flex grow items-center gap-2 px-4 text-caption">
        <img src={iconUrl(icon)} alt="" draggable={false} className="size-4" />
        {isLight ? 'Sorty Light' : 'Sorty'}
      </div>
      {appWindow && (
        <div className="flex">
          <CaptionButton label="Minimize" onClick={() => void appWindow?.minimize()}>
            <path d="M0 5.5h10" />
          </CaptionButton>
          <CaptionButton
            label={maximized ? 'Restore' : 'Maximize'}
            state={maximizeButton.pressed ? 'pressed' : maximizeButton.hovered ? 'hovered' : 'rest'}
            onClick={() => void appWindow?.toggleMaximize()}
          >
            {maximized ? (
              <path d="M2.5 2.5v-1a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1M1.5 2.5h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1Z" />
            ) : (
              <rect x=".5" y=".5" width="9" height="9" rx="1" />
            )}
          </CaptionButton>
          <CaptionButton label="Close" closes onClick={() => void appWindow?.close()}>
            <path d="m.5.5 9 9m0-9-9 9" />
          </CaptionButton>
        </div>
      )}
    </header>
  );
}

interface CaptionButtonProps {
  label: string;
  closes?: boolean;
  state?: 'rest' | 'hovered' | 'pressed';
  onClick: () => void;
  children: ReactNode;
}

/** Windows keeps caption buttons out of the Tab order; Alt+Space and Alt+F4 cover them. */
function CaptionButton({ label, closes, state = 'rest', onClick, children }: CaptionButtonProps) {
  const colors = closes
    ? 'hover:bg-close hover:text-on-close active:opacity-90'
    : 'hover:bg-hover active:bg-pressed data-[state=hovered]:bg-hover data-[state=pressed]:bg-pressed';
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      data-state={state}
      onClick={onClick}
      className={`no-drag flex h-full w-caption items-center justify-center transition-colors duration-instant ${colors}`}
    >
      <svg aria-hidden="true" width="10" height="10" fill="none" stroke="currentColor">
        {children}
      </svg>
    </button>
  );
}
