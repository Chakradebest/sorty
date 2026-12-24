import { ArrowUp, ChevronRight } from 'lucide-react';
import { useEffect, useId } from 'react';
import { IconButton } from '@/components/icon-button';
import { Segmented } from '@/components/segmented';

/** A folder on the way from the one the user added to the one that is open. */
export interface Place {
  /** As the backend calls it. */
  readonly key: string;
  readonly name: string;
}
export type Path = readonly Place[];

export const keyOfPath = (path: Path): string => path.at(-1)?.key ?? '';

interface FolderPathProps {
  /** Name of the folder the user added. */
  root: string;
  path: Path;
  onChange: (path: Path) => void;
}

/** Where you are, as the heading of a screen. Every part of it leads back there. */
export function FolderPath({ root, path, onChange }: FolderPathProps) {
  // The ways back that File Explorer has: Alt+Up and the button on the side of a mouse.
  useEffect(() => {
    if (path.length === 0) return;
    const up = () => onChange(path.slice(0, -1));
    const key = (event: KeyboardEvent) => {
      if (!event.altKey || event.key !== 'ArrowUp') return;
      event.preventDefault();
      up();
    };
    const button = (event: MouseEvent) => {
      if (event.button !== 3) return;
      event.preventDefault();
      up();
    };
    addEventListener('keydown', key);
    addEventListener('mouseup', button);
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('mouseup', button);
    };
  }, [path, onChange]);

  if (path.length === 0) {
    return <h1 className="min-w-0 truncate font-display text-file-name font-strong">{root}</h1>;
  }
  const places = [{ key: '', name: root }, ...path];
  const here = places.at(-1);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <IconButton
        icon={ArrowUp}
        label={`Back to ${places.at(-2)?.name}`}
        shortcut="Alt+↑"
        onClick={() => onChange(path.slice(0, -1))}
      />
      <nav aria-label="Folder" className="flex min-w-0 items-center gap-1">
        {places.slice(0, -1).map((place, depth) => (
          <span key={place.key} className="flex min-w-0 shrink items-center gap-1">
            <button
              type="button"
              onClick={() => onChange(path.slice(0, depth))}
              className="truncate rounded-small px-1 text-text-2 hover:bg-hover hover:text-text"
            >
              {place.name}
            </button>
            <ChevronRight aria-hidden size={16} className="shrink-0 text-text-3" />
          </span>
        ))}
      </nav>
      <h1 className="min-w-0 truncate font-display text-file-name font-strong">{here?.name}</h1>
    </div>
  );
}

export type FolderView = 'review' | 'list';

const views: readonly { value: FolderView; label: string }[] = [
  { value: 'review', label: 'One by one' },
  { value: 'list', label: 'List' },
];

/** Switches between the two ways to look at a folder. */
export function ViewSwitch({
  value,
  onChange,
}: {
  value: FolderView;
  onChange: (view: FolderView) => void;
}) {
  const id = useId();
  return (
    <>
      <span id={id} className="sr-only">
        View
      </span>
      <Segmented aria-labelledby={id} value={value} options={views} onValueChange={onChange} />
    </>
  );
}
