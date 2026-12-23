import { type ReactNode, useState } from 'react';

/** What fills the window beside the sidebar. Give each screen its own key. */
export function Page({ children }: { children: ReactNode }) {
  // Settled once: the first click after typing must not move what is being clicked.
  const [instant] = useState(() => document.documentElement.dataset.input === 'keyboard');
  return (
    <div data-instant={instant} className="page">
      {children}
    </div>
  );
}
