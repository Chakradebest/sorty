import { CircleCheck, Inbox } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Button } from '@/components/button';
import { EmptyState } from '@/components/empty-state';
import { celebrate } from '@/features/play/effects';
import { useRun } from '@/features/play/run';
import { playSound } from '@/features/play/sounds';
import { formatSize, plural } from '@/lib/format';
import { usePreferences } from '@/lib/preferences';
import { system } from '@/lib/system';
import { reviewed, type Session, type Source } from './session';

interface FinishedProps {
  source: Source;
  session: Session;
  onReviewSkipped: () => void;
}

export function Finished({ source, session, onReviewSkipped }: FinishedProps) {
  const waiting = session.skipped.length;
  const again = waiting > 0 && (
    <Button tone="primary" onClick={onReviewSkipped}>
      {source === 'later'
        ? 'Start again'
        : `Review ${plural(waiting, 'skipped file', 'skipped files')}`}
    </Button>
  );

  if (reviewed(session) === 0) {
    if (waiting > 0) {
      return (
        <EmptyState icon={Inbox} title="Only skipped files are left" action={again}>
          You’ve seen everything here. {plural(waiting, 'file is', 'files are')} still undecided.
        </EmptyState>
      );
    }
    return source === 'later' ? (
      <EmptyState icon={Inbox} title="Nothing set aside">
        Files you choose Later for wait here until you’re ready to decide.
      </EmptyState>
    ) : (
      <EmptyState icon={CircleCheck} title="Nothing to review">
        New files in this folder show up here when you open Sorty.
      </EmptyState>
    );
  }

  return <Results session={session} action={again} />;
}

function Results({ session, action }: { session: Session; action: ReactNode }) {
  const { playful } = usePreferences();
  const { longest, best } = useRun();
  const area = useRef<HTMLDivElement>(null);
  const isDone = session.skipped.length === 0;
  useEffect(() => {
    if (!isDone) return;
    playSound('done');
    if (playful) celebrate(area.current);
  }, [isDone, playful]);

  const { keep, later, move, trash } = session.counts;
  const results = [
    keep > 0 && `${plural(keep, 'file', 'files')} kept`,
    move > 0 && `${plural(move, 'file', 'files')} moved`,
    later > 0 && `${plural(later, 'file', 'files')} set aside for later`,
    trash > 0 &&
      `${plural(trash, 'file', 'files')} moved to the ${system.trash} (${formatSize(session.trashedBytes)})`,
  ].filter((line) => line !== false);
  return (
    <div ref={area} className="flex min-h-0 grow flex-col">
      <EmptyState
        icon={CircleCheck}
        title={isDone ? 'All done' : 'Only skipped files are left'}
        action={action}
      >
        {results.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
        {playful && longest >= 5 && (
          <span className="block pt-3 font-strong text-text">
            {longest === best
              ? `${longest} in a row, your best run so far`
              : `Longest run: ${longest} in a row. Your best is ${best}.`}
          </span>
        )}
      </EmptyState>
    </div>
  );
}
