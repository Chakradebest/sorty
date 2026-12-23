import { Flame } from 'lucide-react';
import { useRun } from './run';

/** Below this it's just clicking. */
const NOTABLE = 3;

export function RunBadge() {
  const { length, best } = useRun();
  if (length < NOTABLE) return null;
  const isBest = length === best && length > NOTABLE;
  return (
    // Starts over with each decision, which replays the bump.
    <span
      key={length}
      aria-hidden
      className="run-badge flex shrink-0 items-center gap-1.5 rounded-full bg-selected px-2.5 py-1 text-caption font-strong tabular-nums"
    >
      <Flame size={14} strokeWidth={2} className="text-accent" />
      {length} in a row{isBest && ', your best yet'}
    </span>
  );
}
