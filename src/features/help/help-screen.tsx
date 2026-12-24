import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  FolderPlus,
  type LucideIcon,
  Settings,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/button';
import { isLight } from '@/lib/edition';
import { isWindows, system } from '@/lib/system';

interface HelpScreenProps {
  onAddFolder: () => void;
  onOpenSettings: () => void;
}

/** Everything someone needs who has never seen Sorty, in the order they need it. */
export function HelpScreen({ onAddFolder, onOpenSettings }: HelpScreenProps) {
  return (
    <div className="mx-auto w-full max-w-160 px-6 py-8">
      <h1 className="mb-2 font-display text-title font-strong">Help</h1>
      <p className="text-text-2">
        Sorty shows you the files in a folder one at a time. You decide what happens to each, and
        the next one appears. That’s all there is to it.
      </p>

      <h2 className="mt-8 mb-2 font-strong">Start here</h2>
      <ol className="flex flex-col gap-3">
        <Step number={1} title="Add a folder">
          Pick any folder that needs clearing, such as Downloads. Adding it only makes a list; your
          files stay where they are.
          <div className="pt-2">
            <Button icon={FolderPlus} onClick={onAddFolder}>
              Add folder
            </Button>
          </div>
        </Step>
        <Step number={2} title="Look and decide">
          Drag the file, press a key, or use the buttons below it.
        </Step>
        <Step number={3} title="Change your mind any time">
          <Key>Ctrl+Z</Key> takes back your last decision, and the one before that, and so on.
        </Step>
      </ol>

      <h2 className="mt-8 mb-2 font-strong">What you can do with a file</h2>
      <dl>
        <Row icon={ArrowRight} name="Keep" keys={['→', 'K']}>
          Drag right. The file stays where it is and won’t be shown again.
        </Row>
        <Row icon={ArrowLeft} name="Later" keys={['←', 'L']}>
          Drag left. It goes to the Later list, for when you have time.
        </Row>
        <Row icon={ArrowUp} name="Skip" keys={['↑', 'S']}>
          Drag up. You’ll see it again at the end.
        </Row>
        <Row name="Move" keys={['1 to 9', 'M']}>
          Drop it on a folder in the row below, or press that folder’s number. Once Sorty has seen
          where a kind of file usually goes, it outlines that folder; <Key>Enter</Key> agrees.
        </Row>
        <Row name="Trash" keys={['Delete']}>
          It goes to the {system.trash}, never straight to deletion.
        </Row>
        <Row name="Rename" keys={['F2']}>
          Changes the name and keeps the file where it is.
        </Row>
      </dl>
      <p className="pt-3 text-text-2">
        Press <Key>?</Key> while sorting to see every key.
      </p>

      <h2 className="mt-8 mb-2 font-strong">Many files at once</h2>
      <dl>
        <Row name="List">
          The switch at the top changes between One by one and List. The list shows a whole folder.
          Select several files to move or trash them together.
        </Row>
        <Row name="Folders in a folder" keys={['Alt+↑']}>
          They stand above the files, each with the size of everything in it. Click one to open it.
          The arrow at the top, or a name beside it, leads back out.
        </Row>
        <Row name="Sort and group">
          The button with two arrows decides what comes first and what stands together, such as
          pictures, dates or sizes. Sorty remembers your choice.
        </Row>
        <Row name="Search" keys={['Ctrl+F']}>
          Finds files by name in every folder you added.
        </Row>
        <Row name="Duplicates">
          Finds files with exactly the same contents, even if their names differ.
        </Row>
        <Row name="Rules">
          Moves files that match, such as every PDF with “invoice” in its name. You always see the
          list before anything moves.
        </Row>
        <Row name="Activity">Everything you did, with a way to undo each thing.</Row>
      </dl>

      <h2 className="mt-8 mb-2 font-strong">Make it yours</h2>
      <dl>
        <Row name="Colors">
          Pick a theme in Settings, then your own main, accent and folder colors over it.
          Right-click a folder in the sidebar to give it a color of its own.
        </Row>
        {!isLight && (
          <>
            <Row name="Glass">
              Settings shapes it: light, refraction, depth, dispersion, frost and splay. Frost can
              also be set for each element, such as the sidebar or menus.
            </Row>
            {isWindows && (
              <Row name="Window background">
                In Settings, choose Wallpaper to see your desktop’s picture through the glass, or
                See-through for whatever is behind Sorty, live. That picture never leaves your
                computer. Screenshots and screen sharing leave Sorty out while it is on.
              </Row>
            )}
            <Row name="Sounds">Liquid glass sounds are off until you turn them on in Settings.</Row>
          </>
        )}
      </dl>

      <h2 className="mt-8 mb-2 font-strong">Questions</h2>
      <Question title="Can I lose a file?">
        Sorty never deletes a file for good and never replaces one that is already there. If two
        names clash, it asks. Emptying the {system.trash} yourself is what deletes files.
      </Question>
      <Question title="I trashed the wrong file. What now?">
        Press <Key>Ctrl+Z</Key>, or open Activity and choose Undo next to it. That works until the{' '}
        {system.trash} is emptied.
      </Question>
      <Question title="Why don’t I see a file that is in the folder?">
        You may have decided on it already, or it may be hidden. Settings has a switch for hidden
        files, and “Check for new files” in the menu at the top right looks again.
      </Question>
      <Question title="Why can’t I add some folders?">
        Whole drives and the folders that {system.name} and your apps need are left out, because
        moving files there could break things.
      </Question>
      <Question title="Does anything leave my computer?">
        No. Sorty works without the internet and has no account. What it learns about your folders
        stays on this computer.
      </Question>
      <Question title="It moves too much, or I’d like it plainer.">
        {isLight
          ? 'This is the light version, which already leaves out the effects.'
          : 'Turn off Playful sorting in Settings, or choose Solid instead of Liquid glass there.'}
        <div className="pt-2">
          <Button icon={Settings} onClick={onOpenSettings}>
            Open Settings
          </Button>
        </div>
      </Question>
    </div>
  );
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-small bg-pressed px-1.5 py-0.5 font-text text-caption whitespace-nowrap text-text">
      {children}
    </kbd>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-caption font-strong text-on-accent"
      >
        {number}
      </span>
      <div>
        <h3 className="font-strong">{title}</h3>
        <div className="text-text-2">{children}</div>
      </div>
    </li>
  );
}

interface RowProps {
  icon?: LucideIcon;
  name: string;
  keys?: readonly string[];
  children: ReactNode;
}

function Row({ icon: Icon, name, keys = [], children }: RowProps) {
  return (
    <div className="flex gap-4 border-b border-line py-2.5">
      <dt className="flex w-32 shrink-0 items-center gap-2 self-start font-strong">
        {Icon && <Icon aria-hidden size={16} strokeWidth={1.5} />}
        {name}
      </dt>
      <dd className="grow text-text-2">{children}</dd>
      {keys.length > 0 && (
        <dd className="flex shrink-0 gap-1 self-start">
          {keys.map((key) => (
            <Key key={key}>{key}</Key>
          ))}
        </dd>
      )}
    </div>
  );
}

function Question({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group border-b border-line py-2.5">
      <summary className="flex cursor-default list-none items-center gap-2">
        <ChevronRight
          aria-hidden
          size={16}
          strokeWidth={1.5}
          className="shrink-0 transition-transform duration-quick ease-out group-open:rotate-90"
        />
        {title}
      </summary>
      <div className="pt-2 pl-6 text-text-2">{children}</div>
    </details>
  );
}
