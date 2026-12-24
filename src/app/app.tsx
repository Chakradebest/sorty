import { FolderPlus, FolderTree, FolderX } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/button';
import { ConfirmDialog } from '@/components/dialog';
import { EmptyState } from '@/components/empty-state';
import { InlineError } from '@/components/inline-error';
import { ToastProvider, useToast } from '@/components/toast';
import { TooltipProvider } from '@/components/tooltip';
import { ActivityScreen } from '@/features/activity/activity-screen';
import { DuplicatesScreen } from '@/features/duplicates/duplicates-screen';
import { FilesScreen } from '@/features/files/files-screen';
import { FolderStrip } from '@/features/folders/folder-strip';
import { folderErrorMessage } from '@/features/folders/messages';
import {
  FolderPath,
  type FolderView,
  keyOfPath,
  type Path,
  type Place,
  ViewSwitch,
} from '@/features/folders/place';
import { useFolders } from '@/features/folders/use-folders';
import { HelpScreen } from '@/features/help/help-screen';
import { RecoveryDialog } from '@/features/review/recovery-dialog';
import { ReviewScreen } from '@/features/review/review-screen';
import { inboxOf } from '@/features/review/session';
import { RulesScreen } from '@/features/rules/rules-screen';
import { SettingsScreen } from '@/features/settings/settings-screen';
import { api, toAppError } from '@/ipc/client';
import type { FileQuery } from '@/ipc/generated/FileQuery';
import type { Folder } from '@/ipc/generated/Folder';
import { plural } from '@/lib/format';
import { getPreferences, setPreferences, usePreferences } from '@/lib/preferences';
import { system } from '@/lib/system';
import { Ambient } from './ambient';
import { Page } from './page';
import { Sidebar, type View } from './sidebar';
import { TitleBar } from './title-bar';

// Development only: the condition removes the gallery from release builds.
const Gallery = import.meta.env.DEV ? lazy(() => import('@/features/gallery/gallery')) : null;

const noPath: Path = [];
/** A folder in the way it was last looked at. */
const openFolder = (id: number, path: Path = []): View => ({
  screen: getPreferences().folderView === 'list' ? 'files' : 'folder',
  id,
  path,
});

export function App() {
  return (
    <TooltipProvider delayDuration={500}>
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </TooltipProvider>
  );
}

function Shell() {
  const toast = useToast();
  const folders = useFolders();
  const [chosen, setView] = useState<View>({ screen: 'start' });
  const [search, setSearch] = useState('');
  const [picking, setPicking] = useState(false);
  const [confirmingHome, setConfirmingHome] = useState(false);

  // Reviewing quickly shouldn't count every folder again for each file.
  const { reload } = folders;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const reloadSoon = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void reload(), 250);
  }, [reload]);

  // Opens on the first folder, and falls back to it if the open one is removed.
  const needsFolder = chosen.screen === 'folder' || chosen.screen === 'files';
  const open = needsFolder ? folders.list.find(({ id }) => id === chosen.id) : undefined;
  const first = folders.list[0];
  const lost = chosen.screen === 'start' || (needsFolder && !open);
  const folder = lost ? first : open;
  const view: View = lost && first ? openFolder(first.id) : chosen;
  const { insideFolders } = usePreferences();
  const path = ('path' in view && view.path) || noPath;
  const within = keyOfPath(path);
  const placeName = path.at(-1)?.name ?? folder?.name ?? '';
  const folderId = folder?.id;
  const goTo = useCallback(
    (next: Path) => {
      if (folderId !== undefined) setView(openFolder(folderId, next));
    },
    [folderId],
  );
  const enter = ({ key, name }: Place) => goTo([...path, { key, name }]);
  const heading = folder && <FolderPath root={folder.name} path={path} onChange={goTo} />;
  const viewSwitch = (
    <ViewSwitch
      value={view.screen === 'files' ? 'list' : 'review'}
      onChange={(folderView: FolderView) => {
        setPreferences({ folderView });
        goTo(path);
      }}
    />
  );
  // Its files were left out on purpose, so ask before looking inside after all.
  const isLeftOut = path.length > 0 && folder?.includeSubfolders === false;

  const attempt = async (action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (reason) {
      const error = toAppError(reason);
      if (error.code === 'home_folder') setConfirmingHome(true);
      else toast.show({ text: folderErrorMessage(error) });
    }
  };

  const add = async (request: () => Promise<Folder | null>) => {
    // The picker is one window; asking twice would open two.
    if (picking) return;
    setPicking(true);
    await attempt(async () => {
      const added = await request();
      if (!added) return;
      await folders.reload();
      setView(openFolder(added.id));
    });
    setPicking(false);
  };
  const reviewSet = (title: string, query: FileQuery, startAt?: number) =>
    setView({ screen: 'set', title, query, startAt, back: view });
  const searchFor = (text: string) => {
    setSearch(text);
    if (text.trim() !== '') setView({ screen: 'search' });
    else if (view.screen === 'search') setView({ screen: 'start' });
  };
  const addFolder = () => void add(api.addFolder);
  useEffect(() => {
    // F1 is help in every Windows app.
    const listen = (event: KeyboardEvent) => {
      if (event.key !== 'F1') return;
      event.preventDefault();
      setView({ screen: 'help' });
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);

  return (
    <div className="app-shell flex h-screen flex-col">
      <Ambient />
      <TitleBar />
      <div className="flex min-h-0 grow">
        <Sidebar
          view={view}
          folders={folders}
          search={search}
          onSearch={searchFor}
          onViewChange={(next) => {
            setSearch('');
            setView(next.screen === 'folder' ? openFolder(next.id) : next);
          }}
          onAddFolder={addFolder}
        />
        <main className="app-main relative flex min-w-0 grow flex-col overflow-x-hidden overflow-y-auto rounded-tl-panel border-t border-l border-line bg-surface">
          <Page key={`${view.screen} ${'id' in view ? view.id : ''}`}>
            {(view.screen === 'folder' || view.screen === 'files') &&
              folder &&
              !folder.available && (
                <EmptyState
                  icon={FolderX}
                  title={`${folder.name} isn’t available`}
                  action={
                    <Button onClick={() => void attempt(() => api.rescanFolder(folder.id))}>
                      Check again
                    </Button>
                  }
                >
                  If it’s on another drive, connect it. Your decisions are kept.
                </EmptyState>
              )}
            {(view.screen === 'folder' || view.screen === 'files') &&
              folder?.available &&
              isLeftOut && (
                <div className="flex grow flex-col">
                  <header className="flex h-12 shrink-0 items-center px-6">{heading}</header>
                  <EmptyState
                    icon={FolderTree}
                    title="Sorty isn’t looking in here yet"
                    action={
                      <Button
                        tone="primary"
                        onClick={() =>
                          void attempt(() => api.setIncludeSubfolders(folder.id, true))
                        }
                      >
                        Include subfolders
                      </Button>
                    }
                  >
                    You left out the folders inside {folder.name}. Include them to see and sort
                    their files.
                  </EmptyState>
                </div>
              )}
            {view.screen === 'folder' && folder?.available && !isLeftOut && (
              <ReviewScreen
                key={`${folder.id} ${within} ${insideFolders}`}
                source={{ ...inboxOf(folder.id), within, recursive: insideFolders }}
                title={folder.name}
                heading={heading}
                viewSwitch={viewSwitch}
                inside={
                  <FolderStrip
                    folderId={folder.id}
                    within={within}
                    revision={folders.revision}
                    onOpen={enter}
                  />
                }
                scanned={folders.scans.get(folder.id)}
                revision={folders.revision}
                onChange={reloadSoon}
                subfolders={{
                  included: folder.includeSubfolders,
                  onChange: (include) =>
                    void attempt(() => api.setIncludeSubfolders(folder.id, include)),
                }}
                onRescan={() => void attempt(() => api.rescanFolder(folder.id))}
                onRemove={() =>
                  void attempt(async () => {
                    await api.removeFolder(folder.id);
                    await folders.reload();
                    toast.show({ text: `Removed ${folder.name}. Its files haven’t changed.` });
                  })
                }
                notice={
                  folder.unreadable > 0 && (
                    <InlineError>
                      {system.name} didn’t allow access to{' '}
                      {plural(folder.unreadable, 'subfolder', 'subfolders')}, so those files aren’t
                      included.
                    </InlineError>
                  )
                }
              />
            )}
            {view.screen === 'later' && (
              <ReviewScreen
                key="later"
                source="later"
                title="Later"
                revision={folders.revision}
                onChange={reloadSoon}
              />
            )}
            {folders.loaded && lost && !first && (
              <EmptyState
                icon={FolderPlus}
                title="Choose a folder to review"
                action={
                  <Button tone="primary" disabled={picking} onClick={addFolder}>
                    Add folder
                  </Button>
                }
              >
                Sorty only looks in folders you add, and nothing changes until you decide.
              </EmptyState>
            )}
            {view.screen === 'files' && folder?.available && !isLeftOut && (
              <FilesScreen
                key={`${folder.id} ${within}`}
                title={placeName}
                heading={heading}
                viewSwitch={viewSwitch}
                folderId={folder.id}
                within={within}
                onOpenFolder={enter}
                onUp={() => path.length > 0 && goTo(path.slice(0, -1))}
                text=""
                revision={folders.revision}
                onChange={reloadSoon}
                onReview={(query, startAt) => reviewSet(placeName, query, startAt)}
              />
            )}
            {view.screen === 'search' && (
              <FilesScreen
                title={`Results for “${search.trim()}”`}
                folderId={null}
                text={search}
                revision={folders.revision}
                onChange={reloadSoon}
                onReview={(query, startAt) => reviewSet(`“${search.trim()}”`, query, startAt)}
              />
            )}
            {view.screen === 'set' && (
              <ReviewScreen
                key={JSON.stringify(view.query)}
                source={view.query}
                startAt={view.startAt}
                title={view.title}
                revision={folders.revision}
                onChange={reloadSoon}
                onShowList={() => setView(view.back)}
              />
            )}
            {view.screen === 'duplicates' && <DuplicatesScreen onChange={reloadSoon} />}
            {view.screen === 'rules' && (
              <RulesScreen folders={folders.list} onChange={reloadSoon} />
            )}
            {view.screen === 'activity' && <ActivityScreen onChange={reloadSoon} />}
            {view.screen === 'help' && (
              <HelpScreen
                onAddFolder={addFolder}
                onOpenSettings={() => setView({ screen: 'settings' })}
              />
            )}
            {view.screen === 'settings' && (
              <SettingsScreen onCleared={() => void folders.reload()} />
            )}
            {view.screen === 'gallery' && Gallery && (
              <Suspense>
                <Gallery />
              </Suspense>
            )}
          </Page>
        </main>
      </div>
      <RecoveryDialog />
      <ConfirmDialog
        open={confirmingHome}
        onOpenChange={setConfirmingHome}
        title="Add your whole user folder?"
        confirmLabel="Add user folder"
        onConfirm={() => void add(api.addHomeFolder)}
      >
        It holds everything from your desktop to your downloads. Adding just the folders you want to
        clear is usually easier.
      </ConfirmDialog>
    </div>
  );
}
