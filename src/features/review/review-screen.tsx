import {
  Check,
  ExternalLink,
  FolderMinus,
  FolderSearch,
  FolderTree,
  Info,
  Keyboard,
  List,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Undo2,
} from 'lucide-react';
import { AnimatePresence, domMax, LazyMotion, MotionConfig } from 'motion/react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { setAmbient } from '@/app/ambient';
import { ConfirmDialog } from '@/components/dialog';
import { EmptyState } from '@/components/empty-state';
import { Glass } from '@/components/glass';
import { IconButton } from '@/components/icon-button';
import { Menu, MenuItem, MenuSeparator } from '@/components/menu';
import { Progress } from '@/components/progress';
import { useToast } from '@/components/toast';
import { Companion } from '@/features/play/companion';
import { headFor, swallow } from '@/features/play/effects';
import { learn, suggest } from '@/features/play/habits';
import { extendRun, shortenRun } from '@/features/play/run';
import { RunBadge } from '@/features/play/run-badge';
import { playSound } from '@/features/play/sounds';
import { api, toAppError } from '@/ipc/client';
import type { Destination } from '@/ipc/generated/Destination';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import { formatCount, formatSize, plural, splitName } from '@/lib/format';
import { useNarrow } from '@/lib/narrow';
import { setPreferences, usePreferences } from '@/lib/preferences';
import { system } from '@/lib/system';
import { ActionBar } from './action-bar';
import { Deck } from './deck';
import { DetailsPanel } from './details-panel';
import { FileCard } from './file-card';
import { Finished } from './finished';
import type { Swipe } from './gesture';
import { Pockets, usePockets } from './pockets';
import { isPhoto, keepPhotos, loadPhoto, usePhotoRoom } from './previews/photos';
import { Preview } from './previews/preview';
import type { Tones } from './previews/tone';
import { RenameDialog } from './rename-dialog';
import { ReviewOrderMenu } from './review-order-menu';
import { type ActionKind, reviewed, type Source, sessionOf, useHistory } from './session';
import { ShortcutsDialog } from './shortcuts-dialog';
import { useReview } from './use-review';
import { useShortcuts } from './use-shortcuts';

interface ReviewScreenProps {
  source: Source;
  title: string;
  /** The same, or the way there. */
  heading?: ReactNode;
  /** Switches to another way of looking at it. */
  viewSwitch?: ReactNode;
  /** The folders in here, to go into one. */
  inside?: ReactNode;
  /** Shown above the file, such as folders that couldn't be read. */
  notice?: ReactNode;
  /** Files found so far, while a scan is running. */
  scanned?: number | undefined;
  revision: number;
  onChange: () => void;
  onRescan?: () => void;
  onRemove?: () => void;
  /** Undefined where it doesn't apply. */
  subfolders?: { included: boolean; onChange: (include: boolean) => void };
  /** Shows the same files as a list. */
  onShowList?: () => void;
  startAt?: number | undefined;
}

type Dialog =
  | { kind: 'rename' | 'trash' | 'program' | 'remove'; file?: ReviewFile }
  | { kind: 'shortcuts' }
  | { kind: 'taken'; file: ReviewFile; destination: Destination; suggestion: string };

export function ReviewScreen({
  source,
  title,
  heading,
  viewSwitch,
  inside,
  notice,
  scanned,
  revision,
  onChange,
  onRescan,
  onRemove,
  subfolders,
  onShowList,
  startAt,
}: ReviewScreenProps) {
  const toast = useToast();
  const preferences = usePreferences();
  const { confirmTrash } = preferences;
  // In a narrow window the panel covers the file, so it opens only on request.
  const narrow = useNarrow();
  const [overlaid, setOverlaid] = useState(false);
  const showDetails = narrow ? overlaid : preferences.showDetails;
  const toggleDetails = () => {
    if (narrow) setOverlaid(!overlaid);
    else setPreferences({ showDetails: !showDetails });
  };
  const history = useHistory();
  const session = sessionOf(history, source);
  const review = useReview(source, { revision, onChange, startAt });
  const { current, upcoming, remaining, busy } = review.state;
  const { playful } = preferences;
  // In play the keyboard gets the show too. The next file is there at once either way.
  const motion = playful
    ? { ...review.state.motion, animated: review.state.motion.action !== null, playful }
    : review.state.motion;
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [destinations, setDestinations] = useState<readonly Destination[] | null>(null);
  const [extra, setExtra] = useState<{ id: number; details: Map<string, string> }>();
  const [seen, setSeen] = useState<{ id: number; tones: Tones }>();
  // Files without colors of their own leave the backdrop to the theme.
  const showsPhoto = current ? isPhoto(current) : false;
  useEffect(() => {
    if (!showsPhoto) setAmbient(null);
  }, [showsPhoto]);
  useEffect(() => () => setAmbient(null), []);
  const [aim, setAim] = useState<Swipe | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { pockets, refresh } = usePockets();
  const [overPocket, setOverPocket] = useState<number | null>(null);
  const [sent, setSent] = useState<ReadonlyMap<number, number>>(new Map());
  const suggested = current ? suggest(current, pockets) : null;
  const isLater = source === 'later';

  const currentId = current?.id;
  const addDetail = useCallback(
    (label: string, value: string) => {
      if (currentId === undefined) return;
      setExtra((shown) => {
        const details = new Map(shown?.id === currentId ? shown.details : []);
        return { id: currentId, details: details.set(label, value) };
      });
    },
    [currentId],
  );

  const learnTones = useCallback(
    (tones: Tones) => {
      if (currentId !== undefined) setSeen({ id: currentId, tones });
    },
    [currentId],
  );
  const tones = seen?.id === currentId ? seen?.tones : undefined;

  const play = (action: ActionKind) => {
    if (!playful) return playSound(action);
    swallow(action);
    playSound(action, extendRun().length);
  };
  const undo = (animated: boolean) => {
    shortenRun();
    void review.step('undo', animated);
  };
  const act: typeof review.act = async (kind, ...rest) => {
    const done = await review.act(kind, ...rest);
    if (done) play(kind);
    return done;
  };
  const undoAction = { label: 'Undo', run: () => undo(true) };

  const keep = (animated: boolean) => act('keep', animated, (file) => api.decide(file.id, 'keep'));
  // In the Later list the file is already set aside, so it only waits its turn.
  const later = (animated: boolean) =>
    isLater
      ? act('skip', animated)
      : act('later', animated, (file) => api.decide(file.id, 'later'));
  const skip = (animated: boolean) => act('skip', animated);

  const trash = async (animated: boolean) => {
    if (!current) return;
    const { name } = current;
    const done = await act('trash', animated, (file) => api.trashFile(file.id));
    if (done) toast.show({ text: `Moved ${name} to the ${system.trash}`, action: undoAction });
  };
  const askTrash = (animated: boolean) => {
    if (!current) return;
    if (confirmTrash) setDialog({ kind: 'trash', file: current });
    else void trash(animated);
  };

  const move = async (destination: Destination, name: string | null = null): Promise<boolean> => {
    setDestinations(null);
    if (!current) return false;
    const file = current;
    headFor(destination.id);
    try {
      const done = await act('move', true, ({ id }) => api.moveFile(id, destination.id, name), [
        'name_taken',
      ]);
      if (done) {
        toast.show({ text: `Moved ${file.name} to ${destination.name}`, action: undoAction });
        learn(file, destination.id);
        setSent((sent) => new Map(sent).set(destination.id, (sent.get(destination.id) ?? 0) + 1));
        void refresh();
      }
      return done;
    } catch (reason) {
      const error = toAppError(reason);
      if (error.code === 'name_taken') {
        setDialog({ kind: 'taken', file, destination, suggestion: error.suggestion });
      }
      return false;
    }
  };
  const pickDestination = async () => {
    setDestinations(null);
    try {
      const picked = await api.pickDestination();
      if (picked) await move(picked);
    } catch (reason) {
      await review.report(toAppError(reason), current?.name ?? '');
    }
  };
  /** Adds a folder to the row, without moving anything yet. */
  const addPocket = async () => {
    try {
      if (await api.pickDestination()) await refresh();
    } catch (reason) {
      await review.report(toAppError(reason), current?.name ?? '');
    }
  };
  const sendTo = async (id: number | null | undefined) => {
    const destination = pockets.find((folder) => folder.id === id);
    return destination ? move(destination) : false;
  };
  const openMove = async () => {
    if (!current) return;
    const recent = await api.recentDestinations().catch(() => []);
    // With nothing to choose from, the menu would only be in the way.
    if (recent.length === 0) await pickDestination();
    else setDestinations(recent);
  };

  const inExplorer = async (run: () => Promise<void>) => {
    if (!current) return;
    try {
      await run();
    } catch (reason) {
      const error = toAppError(reason);
      if (error.code === 'is_program') setDialog({ kind: 'program', file: current });
      else await review.report(error, current.name);
    }
  };

  useShortcuts(
    {
      keep: () => void keep(false),
      later: () => void later(false),
      skip: () => void skip(false),
      trash: () => askTrash(false),
      move: () => void openMove(),
      rename: () => {
        if (current) setDialog({ kind: 'rename', file: current });
      },
      undo: () => undo(false),
      redo: () => void review.step('redo', false),
      details: toggleDetails,
      pocket: (number) => {
        const folder = pockets[number - 1];
        if (folder) void move(folder);
        return folder !== undefined;
      },
      suggested: () => {
        if (suggested !== null) void sendTo(suggested);
        return suggested !== null;
      },
      help: () => setDialog({ kind: 'shortcuts' }),
      play: () => {
        const media = stage.current?.querySelector<HTMLMediaElement>('video, audio');
        if (!media) return false;
        if (media.paused) void media.play().catch(() => {});
        else media.pause();
        return true;
      },
    },
    dialog === null && destinations === null,
  );

  const room = usePhotoRoom();
  // Photos decode ahead, so the next file is there the moment it's needed.
  useEffect(() => {
    const files = current ? [current, ...upcoming] : [];
    keepPhotos(files, room);
    for (const file of files) {
      if (isPhoto(file) && !file.onlineOnly) loadPhoto(file, room).catch(() => {});
    }
  }, [current, upcoming, room]);
  useEffect(() => () => keepPhotos([], { width: 0, height: 0 }), []);

  const done = reviewed(session);
  const total = done + remaining + session.skipped.length;
  const close = () => setDialog(null);
  const [nameStart, nameEnd] = splitName(current?.name ?? '');

  return (
    <div className="review-screen flex min-h-0 grow flex-col overflow-hidden">
      <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-2 pr-3 pl-6">
        {heading ?? <h1 className="truncate font-display text-file-name font-strong">{title}</h1>}
        <p role="status" className="ml-2 grow truncate text-text-2 tabular-nums">
          {scanned !== undefined && !current
            ? `Looking for files… ${formatCount(scanned)}`
            : total > 0 && `${formatCount(done)} of ${formatCount(total)} reviewed`}
        </p>
        {playful && <RunBadge />}
        {viewSwitch}
        <Glass part="bar" panel className="app-tools flex items-center gap-1">
          <IconButton
            icon={Undo2}
            label="Undo"
            shortcut="Ctrl+Z"
            disabled={history.undo.length === 0}
            onClick={() => undo(true)}
          />
          {onShowList && <IconButton icon={List} label="Show as list" onClick={onShowList} />}
          <ReviewOrderMenu
            hasInside={inside !== undefined}
            onChange={() => void review.restart()}
          />
          <IconButton
            icon={Info}
            label={showDetails ? 'Hide details' : 'Show details'}
            shortcut="I"
            aria-pressed={showDetails}
            onClick={toggleDetails}
          />
          <Menu trigger={<IconButton icon={MoreHorizontal} label="More" />} align="end">
            {current && (
              <>
                <MenuItem
                  icon={ExternalLink}
                  onSelect={() => void inExplorer(() => api.openFile(current.id, false))}
                >
                  Open
                </MenuItem>
                <MenuItem
                  icon={FolderSearch}
                  onSelect={() => void inExplorer(() => api.revealFile(current.id))}
                >
                  Show in {system.fileManager}
                </MenuItem>
                <MenuItem
                  icon={Pencil}
                  shortcut="F2"
                  onSelect={() => setDialog({ kind: 'rename', file: current })}
                >
                  Rename
                </MenuItem>
                <MenuSeparator />
              </>
            )}
            {onRescan && (
              <MenuItem icon={RefreshCw} onSelect={onRescan}>
                Check for new files
              </MenuItem>
            )}
            {subfolders && (
              <MenuItem
                icon={subfolders.included ? Check : FolderTree}
                onSelect={() => subfolders.onChange(!subfolders.included)}
              >
                {subfolders.included ? 'Subfolders are included' : 'Include subfolders'}
              </MenuItem>
            )}
            <MenuItem
              icon={Keyboard}
              shortcut="?"
              onSelect={() => setDialog({ kind: 'shortcuts' })}
            >
              Keyboard shortcuts
            </MenuItem>
            {onRemove && (
              <>
                <MenuSeparator />
                <MenuItem icon={FolderMinus} onSelect={() => setDialog({ kind: 'remove' })}>
                  Remove folder from Sorty
                </MenuItem>
              </>
            )}
          </Menu>
        </Glass>
      </header>
      <div className="relative px-6">
        <Progress value={done} max={total} label="Files reviewed" />
        {playful && current && <Companion value={done} max={total} />}
      </div>
      {inside}
      {notice && <div className="px-6 pt-3">{notice}</div>}

      {/* Tells screen readers about each new file. */}
      <p aria-live="polite" className="sr-only">
        {current &&
          `${current.name}, ${current.typeName}, ${formatSize(current.size)}. ${plural(remaining, 'file', 'files')} left.`}
      </p>

      {current === null && scanned === undefined && (
        <Finished
          source={source}
          session={session}
          onReviewSkipped={() => void review.reviewSkipped()}
        />
      )}
      {current === null && scanned !== undefined && (
        <EmptyState icon={FolderSearch} title="Looking for files">
          The first ones appear here in a moment.
        </EmptyState>
      )}
      {current && (
        <div className="relative flex min-h-0 grow gap-6 pl-6">
          <div className={`flex min-w-0 grow flex-col ${showDetails ? 'narrow:pr-6' : 'pr-6'}`}>
            <div ref={stage} className="relative mt-4 min-h-0 grow">
              {playful && <Deck count={upcoming.length} />}
              <LazyMotion features={domMax} strict>
                <MotionConfig reducedMotion="user">
                  <AnimatePresence initial={false} custom={motion}>
                    <FileCard
                      key={current.id}
                      motion={motion}
                      tone={tones?.top}
                      onAim={setAim}
                      onPocket={setOverPocket}
                      onDrop={sendTo}
                      onSwipe={(action) => ({ keep, later, skip })[action](true)}
                    >
                      <Preview file={current} onDetail={addDetail} onTone={learnTones} />
                    </FileCard>
                  </AnimatePresence>
                </MotionConfig>
              </LazyMotion>
              <ActionBar
                busy={busy}
                tone={tones?.bottom}
                // Measured with the photo at rest.
                tint={aim ? undefined : tones?.tint}
                shade={tones?.shade}
                lit={
                  aim
                    ? { drop: aim.action, commits: aim.commits }
                    : destinations && { drop: 'move', commits: false }
                }
                isLater={isLater}
                onKeep={() => void keep(true)}
                onLater={() => void later(true)}
                onSkip={() => void skip(true)}
                onTrash={() => askTrash(true)}
                destinations={destinations}
                onOpenMove={() => void openMove()}
                onCloseMove={() => setDestinations(null)}
                onMove={(destination) => void move(destination)}
                onPickDestination={() => void pickDestination()}
              />
            </div>
            <Pockets
              pockets={pockets}
              counts={sent}
              open={overPocket}
              suggested={suggested}
              onSend={(folder) => void move(folder)}
              onAdd={() => void addPocket()}
            />
            <div className="py-3">
              <h2 title={current.name} className="flex text-file-name font-strong">
                <span className="truncate">{nameStart}</span>
                <span className="shrink-0 whitespace-pre">{nameEnd}</span>
              </h2>
              <p className="truncate text-text-2">{current.location}</p>
            </div>
          </div>
          {showDetails && (
            <DetailsPanel
              file={current}
              extra={extra?.id === current.id ? extra.details : new Map()}
            />
          )}
        </div>
      )}

      {dialog?.kind === 'rename' && dialog.file && (
        <RenameDialog file={dialog.file} onRename={review.rename} onClose={close} />
      )}
      {dialog?.kind === 'shortcuts' && <ShortcutsDialog onClose={close} />}
      <ConfirmDialog
        open={dialog?.kind === 'trash'}
        onOpenChange={close}
        title={`Move ${current?.name ?? ''} to the ${system.trash}?`}
        confirmLabel={`Move to ${system.trash}`}
        tone="danger"
        onConfirm={() => void trash(true)}
      >
        You can undo this. To stop being asked, change it in Settings.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === 'program'}
        onOpenChange={close}
        title={`Open ${current?.name ?? ''}?`}
        confirmLabel="Open"
        tone="danger"
        onConfirm={() => void inExplorer(() => api.openFile(current?.id ?? 0, true))}
      >
        Opening this kind of file can run a program. Only open it if you know where it came from.
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.kind === 'taken'}
        onOpenChange={close}
        title={
          dialog?.kind === 'taken'
            ? `${dialog.destination.name} already has a file named ${dialog.file.name}`
            : ''
        }
        confirmLabel="Keep both"
        onConfirm={() => {
          if (dialog?.kind === 'taken') void move(dialog.destination, dialog.suggestion);
        }}
      >
        {dialog?.kind === 'taken' &&
          `The file you’re moving would be named ${dialog.suggestion}. Nothing gets replaced.`}
      </ConfirmDialog>
      {onRemove && (
        <ConfirmDialog
          open={dialog?.kind === 'remove'}
          onOpenChange={close}
          title={`Remove ${title} from Sorty?`}
          confirmLabel="Remove from Sorty"
          onConfirm={onRemove}
        >
          Your files stay where they are. Sorty forgets what you decided to keep or look at later in
          this folder.
        </ConfirmDialog>
      )}
    </div>
  );
}
