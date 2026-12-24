import { clearMocks, mockConvertFileSrc, mockIPC } from '@tauri-apps/api/mocks';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { emptyHistory, getHistory, updateHistory } from '@/features/review/session';
import type { ActivityEntry } from '@/ipc/generated/ActivityEntry';
import type { AppError } from '@/ipc/generated/AppError';
import type { FileGroup } from '@/ipc/generated/FileGroup';
import type { FileQuery } from '@/ipc/generated/FileQuery';
import type { Folder } from '@/ipc/generated/Folder';
import type { ListOrder } from '@/ipc/generated/ListOrder';
import type { Recovery } from '@/ipc/generated/Recovery';
import type { ReviewFile } from '@/ipc/generated/ReviewFile';
import type { Rule } from '@/ipc/generated/Rule';
import type { Subfolder } from '@/ipc/generated/Subfolder';
import { getPreferences, setPreferences } from '@/lib/preferences';
import { App } from './app';

const downloads: Folder = {
  id: 1,
  name: 'Downloads',
  path: 'C:\\Users\\ana\\Downloads',
  available: true,
  includeSubfolders: true,
  lastScanAt: 1_766_000_000_000,
  unreadable: 0,
  pending: 3,
  kept: 0,
  later: 0,
  bytes: 0,
};

const file = (id: number, name: string): ReviewFile => ({
  id,
  name,
  location: downloads.path,
  typeName: 'Text Document',
  kind: 'other',
  size: 2048,
  createdAt: 1_766_000_000_000,
  modifiedAt: 1_766_000_000_000,
  onlineOnly: false,
  state: 'no',
});

interface Setup {
  folders?: Folder[];
  files?: ReviewFile[];
  /** What the folder picker leads to. */
  added?: Folder | AppError | null;
  /** Commands that fail, each time or once. */
  failures?: Record<string, AppError[]>;
  recovery?: Recovery;
  /** Folders inside others, by the key of the one around them. */
  inside?: Record<string, Subfolder[]>;
  groups?: FileGroup[];
}

const quiet = [
  'files_summary',
  'activity_page',
  'rules_list',
  'settings_get',
  'duplicates_cancel',
  'subfolders',
  'folder_sizes',
  'folder_sizes_stop',
  'file_types',
  'files_groups',
  'files_page',
];
const activity: ActivityEntry[] = [
  {
    id: 8,
    kind: 'move',
    status: 'done',
    name: 'a.pdf',
    source: 'C:\\In',
    destination: 'C:\\Out',
    at: 1_766_000_000_000,
  },
  {
    id: 7,
    kind: 'trash',
    status: 'undone',
    name: 'b.pdf',
    source: 'C:\\In',
    destination: null,
    at: 1_766_000_000_000,
  },
];
const rules: Rule[] = [
  {
    id: 3,
    destination: { id: 7, name: 'Invoices', path: 'C:\\Invoices' },
    rule: {
      name: '',
      enabled: true,
      folderId: 1,
      extensions: ['pdf'],
      nameContains: 'invoice',
      minSize: 0,
      minAgeDays: 30,
      destinationId: 7,
    },
  },
];

/** What was asked of the backend, in order. */
let lists: { query: FileQuery; order: ListOrder }[] = [];
let queues: FileQuery[] = [];

/** A small stand-in for the backend that keeps the same rules. */
function backend({
  folders = [],
  files = [],
  added = null,
  failures = {},
  recovery,
  inside = {},
  groups = [],
}: Setup) {
  const calls: string[] = [];
  lists = [];
  queues = [];
  const state = new Map(files.map((entry) => [entry.id, 'pending']));
  const done: { id: number; before: string }[] = [];
  const change = (id: number, next: string) => {
    done.push({ id, before: state.get(id) ?? '' });
    state.set(id, next);
  };
  mockConvertFileSrc('windows');
  mockIPC(async (command, payload) => {
    const args = (payload ?? {}) as { id: number; choice: string };
    if (
      ![
        'folders_list',
        'review_queue',
        'recovery_report',
        'name_check',
        'destinations_recent',
        'live_glass',
        'memory_save',
        ...quiet,
      ].includes(command)
    ) {
      calls.push(`${command} ${JSON.stringify(args)}`);
    }
    const failure = failures[command]?.shift();
    if (failure) throw failure;
    switch (command) {
      case 'folders_list':
        return folders;
      case 'folder_add':
      case 'folder_add_confirmed':
        if (added && 'code' in added) throw added;
        if (added) folders = [...folders, added];
        return added;
      case 'folder_remove':
        folders = [];
        return null;
      case 'subfolders':
        return inside[(payload as { within: string }).within] ?? [];
      case 'files_page':
        lists.push(payload as unknown as (typeof lists)[number]);
        return { files, total: files.length, bytes: files.length * 2048 };
      case 'files_groups':
        return groups;
      case 'file_types':
        return [];
      case 'review_queue': {
        queues.push((payload as unknown as { query: FileQuery }).query);
        const { later, skipped, first } = args as unknown as {
          later: boolean;
          skipped: number[];
          first: number | null;
        };
        const left = files.filter(
          ({ id }) => state.get(id) === (later ? 'later' : 'pending') && !skipped.includes(id),
        );
        left.sort((a, b) => Number(b.id === first) - Number(a.id === first));
        return { files: left.slice(0, 3), remaining: left.length };
      }
      case 'file_decide':
        change(args.id, args.choice);
        return done.length;
      case 'file_trash':
      case 'file_move':
        change(args.id, 'gone');
        return done.length;
      case 'file_rename':
        return 50;
      case 'undo': {
        const last = done.pop();
        if (last) state.set(last.id, last.before);
        return last?.id;
      }
      case 'destinations_recent':
        return [{ id: 7, name: 'Invoices', path: 'C:\\Invoices' }];
      case 'files_summary': {
        const { ids } = args as unknown as { ids: number[] };
        return { count: ids.length, bytes: ids.length * 2048 };
      }
      case 'duplicates_find':
        return [{ files, wasted: 4096 }];
      case 'duplicates_trash':
      case 'rules_apply':
        return { done: [91, 92], failed: [{ name: 'x.txt', error: { code: 'last_copy' } }] };
      case 'activity_page':
        return activity;
      case 'rules_list':
        return rules;
      case 'rules_plan':
        return {
          id: 5,
          summary: { count: 1, bytes: 2048 },
          moves: [{ id: 1, name: 'one.txt', source: 'C:\\In', destination: 'C:\\Invoices' }],
        };
      case 'settings_get':
        return { order: 'newest', group: 'none', includeHidden: false };
      case 'recovery_report':
        return recovery ?? { resolved: 0, unclear: [] };
      default:
        return null;
    }
  });
  return calls;
}

const three = [file(1, 'one.txt'), file(2, 'two.txt'), file(3, 'three.txt')];
const shows = (name: string) =>
  waitFor(() => expect(document.querySelector('h2[title]')?.getAttribute('title')).toBe(name));
const press = (key: string, options = {}) => fireEvent.keyDown(document.body, { key, ...options });

beforeEach(() => {
  updateHistory(() => emptyHistory);
  setPreferences({
    confirmTrash: false,
    showDetails: true,
    folderView: 'review',
    insideFolders: true,
    listSort: 'modified',
    listDescending: true,
    listGroup: 'none',
  });
});
afterEach(() => {
  cleanup();
  clearMocks();
});

const subfolder = (key: string, name: string, pending = 0): Subfolder => ({
  key,
  name,
  path: `${downloads.path}\\${name}`,
  files: pending,
  pending,
  modifiedAt: 1_766_000_000_000,
});

describe('folders inside folders', () => {
  const inside = { '': [subfolder('aa', 'Projects', 12)], aa: [subfolder('aabb', 'Web')] };

  it('goes through a folder inside, and back out', async () => {
    backend({ folders: [downloads], files: three, inside });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Open Projects' }));
    await screen.findByRole('heading', { name: 'Projects', level: 1 });
    expect(queues.at(-1)).toMatchObject({ folderId: 1, within: 'aa', recursive: true });
    await user.click(await screen.findByRole('button', { name: 'Open Web' }));
    await screen.findByRole('heading', { name: 'Web', level: 1 });
    // The way back is shown, and Alt+Up takes one step of it.
    const way = screen.getByRole('navigation', { name: 'Folder' });
    expect(way.textContent).toBe('DownloadsProjects');
    fireEvent.keyDown(document.body, { key: 'ArrowUp', altKey: true });
    await screen.findByRole('heading', { name: 'Projects', level: 1 });
    await user.click(screen.getByRole('button', { name: 'Back to Downloads' }));
    await screen.findByRole('heading', { name: 'Downloads', level: 1 });
    expect(queues.at(-1)).toMatchObject({ within: '' });
  });

  it('can leave out the files inside folders', async () => {
    backend({ folders: [downloads], files: three, inside });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Sort and group' }));
    await user.click(
      await screen.findByRole('menuitemcheckbox', { name: 'Also files inside folders' }),
    );
    await waitFor(() => expect(queues.at(-1)?.recursive).toBe(false));
  });

  it('switches to a list of the same place, and remembers that', async () => {
    backend({ folders: [downloads], files: three, inside });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Open Projects' }));
    await user.click(await screen.findByRole('radio', { name: 'List' }));
    await screen.findByText(/1 folder, 3 files/);
    expect(lists.at(-1)?.query).toMatchObject({ within: 'aa', recursive: false });
    expect(getPreferences().folderView).toBe('list');
    // The folder in the sidebar leads back to the top, still as a list.
    await user.click(screen.getByRole('button', { name: /Downloads.*to review/ }));
    await waitFor(() => expect(lists.at(-1)?.query.within).toBe(''));
  });

  it('sorts and groups the list as chosen', async () => {
    backend({
      folders: [downloads],
      files: three,
      groups: [{ key: '3', folder: null, files: 3, bytes: 6144 }],
    });
    setPreferences({ folderView: 'list' });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Date modified' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Name' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Kind' }));
    await waitFor(() =>
      expect(lists.at(-1)?.order).toMatchObject({ sort: 'name', descending: false, group: 'kind' }),
    );
    // What "ascending" is called depends on what is sorted.
    expect(screen.getByRole('menuitemradio', { name: 'A to Z' }).ariaChecked).toBe('true');
    expect(getPreferences()).toMatchObject({ listSort: 'name', listGroup: 'kind' });
  });

  it('asks before looking into folders that were left out', async () => {
    const calls = backend({
      folders: [{ ...downloads, includeSubfolders: false }],
      files: three,
      inside,
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Open Projects' }));
    await user.click(await screen.findByRole('button', { name: 'Include subfolders' }));
    expect(calls).toEqual(['folder_set_subfolders {"id":1,"include":true}']);
  });
});

describe('folders', () => {
  it('starts by asking for a folder, then opens the one that was added', async () => {
    backend({ added: downloads, files: three });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Choose a folder to review' });
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Add folder' }));
    await screen.findByRole('heading', { name: 'Downloads' });
    const item = screen.getByRole('button', { name: /Downloads.*3 to review/ });
    expect(item.getAttribute('aria-current')).toBe('page');
    await shows('one.txt');
  });

  it('explains why a folder was refused', async () => {
    backend({ folders: [downloads], added: { code: 'already_added', name: 'Downloads' } });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Add folder' }));
    expect(await screen.findByText('That folder is already part of Downloads.')).toBeTruthy();
  });

  it('asks before adding the home folder', async () => {
    const calls = backend({ added: { code: 'home_folder' } });
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Choose a folder to review' });
    await user.click(screen.getAllByRole('button', { name: 'Add folder' })[0] as HTMLElement);
    await user.click(await screen.findByRole('button', { name: 'Add user folder' }));
    await waitFor(() => expect(calls).toContain('folder_add_confirmed {}'));
  });

  it('removes a folder only after confirmation', async () => {
    const calls = backend({ folders: [downloads], files: three });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'More' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remove folder from Sorty' }));
    expect(calls).toEqual([]);
    await user.click(await screen.findByRole('button', { name: 'Remove from Sorty' }));
    await screen.findByRole('heading', { name: 'Choose a folder to review' });
    expect(calls).toEqual(['folder_remove {"id":1}']);
  });

  it('keeps decisions visible when a folder is unavailable', async () => {
    backend({ folders: [{ ...downloads, available: false }] });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Downloads isn’t available' })).toBeTruthy();
  });
});

describe('reviewing', () => {
  it('goes through a folder with the keyboard and sums up', async () => {
    const calls = backend({ folders: [downloads], files: three });
    render(<App />);
    await shows('one.txt');
    press('ArrowRight');
    await shows('two.txt');
    expect(screen.getByText('1 of 3 reviewed')).toBeTruthy();
    press('ArrowLeft');
    await shows('three.txt');
    press('Delete');
    await screen.findByRole('heading', { name: 'All done' });
    expect(calls).toEqual([
      'file_decide {"id":1,"choice":"keep"}',
      'file_decide {"id":2,"choice":"later"}',
      'file_trash {"id":3}',
    ]);
    expect(screen.getByText('1 file moved to the Recycle Bin (2 KB)')).toBeTruthy();
  });

  it('acts on one file at a time, however fast the keys come', async () => {
    const calls = backend({ folders: [downloads], files: three });
    render(<App />);
    await shows('one.txt');
    press('Delete');
    press('Delete');
    press('Delete', { repeat: true });
    await shows('two.txt');
    expect(calls).toEqual(['file_trash {"id":1}']);
  });

  it('undoes actions and skips in order', async () => {
    const calls = backend({ folders: [downloads], files: three });
    render(<App />);
    await shows('one.txt');
    press('ArrowUp');
    await shows('two.txt');
    press('ArrowRight');
    await shows('three.txt');
    press('z', { ctrlKey: true });
    await shows('two.txt');
    press('z', { ctrlKey: true });
    await shows('one.txt');
    expect(calls).toEqual(['file_decide {"id":2,"choice":"keep"}', 'undo {}']);
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Undo' }).disabled).toBe(true);
  });

  it('takes back its offer to undo once something else has happened', async () => {
    backend({ folders: [downloads], files: three });
    render(<App />);
    await shows('one.txt');
    press('Delete');
    await screen.findByText('Moved one.txt to the Recycle Bin');
    await shows('two.txt');
    press('ArrowRight');
    await shows('three.txt');
    expect(screen.queryByText('Moved one.txt to the Recycle Bin')).toBeNull();
  });

  it('offers skipped files again at the end', async () => {
    backend({ folders: [downloads], files: three.slice(0, 1) });
    const user = userEvent.setup();
    render(<App />);
    await shows('one.txt');
    press('s');
    await user.click(await screen.findByRole('button', { name: 'Review 1 skipped file' }));
    await shows('one.txt');
  });

  it('leaves the file in place when an action fails, and says why', async () => {
    backend({
      folders: [downloads],
      files: three,
      failures: { file_trash: [{ code: 'no_recycle_bin' }] },
    });
    render(<App />);
    await shows('one.txt');
    press('Delete');
    expect(await screen.findByText(/This drive has no Recycle Bin/)).toBeTruthy();
    await shows('one.txt');
    expect(screen.getByText('0 of 3 reviewed')).toBeTruthy();
  });

  it('asks before trashing if the setting is on', async () => {
    setPreferences({ confirmTrash: true });
    const calls = backend({ folders: [downloads], files: three });
    const user = userEvent.setup();
    render(<App />);
    await shows('one.txt');
    press('Delete');
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(calls).toEqual([]);
    press('Delete');
    await user.click(await screen.findByRole('button', { name: 'Move to Recycle Bin' }));
    await shows('two.txt');
    expect(calls).toEqual(['file_trash {"id":1}']);
  });

  it('moves with M and a number, and keeps both files on a conflict', async () => {
    const calls = backend({
      folders: [downloads],
      files: three,
      failures: { file_move: [{ code: 'name_taken', suggestion: 'one (2).txt' }] },
    });
    const user = userEvent.setup();
    render(<App />);
    await shows('one.txt');
    press('m');
    const menu = await screen.findByRole('menu');
    fireEvent.keyDown(menu, { key: '1' });
    await user.click(await screen.findByRole('button', { name: 'Keep both' }));
    await shows('two.txt');
    expect(calls.filter((call) => call.startsWith('file_move'))).toEqual([
      'file_move {"id":1,"destination":7,"name":null}',
      'file_move {"id":1,"destination":7,"name":"one (2).txt"}',
    ]);
  });

  it('renames with F2 and shows a taken name in the dialog', async () => {
    const calls = backend({
      folders: [downloads],
      files: three,
      failures: { file_rename: [{ code: 'name_taken', suggestion: 'new (2).txt' }] },
    });
    const user = userEvent.setup();
    render(<App />);
    await shows('one.txt');
    press('F2');
    const field = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Name' });
    expect(field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0)).toBe('one');
    await user.clear(field);
    await user.type(field, 'new.txt{Enter}');
    expect(await screen.findByText('That name is taken. “new (2).txt” is free.')).toBeTruthy();
    await user.clear(field);
    await user.type(field, 'new (2).txt{Enter}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.at(-1)).toBe('file_rename {"id":1,"name":"new (2).txt"}');
  });

  it('asks before opening a program', async () => {
    const calls = backend({
      folders: [downloads],
      files: three,
      failures: { file_open: [{ code: 'is_program' }] },
    });
    const user = userEvent.setup();
    render(<App />);
    await shows('one.txt');
    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Open' }));
    await user.click(await screen.findByRole('button', { name: 'Open' }));
    expect(calls).toEqual([
      'file_open {"id":1,"confirmed":false}',
      'file_open {"id":1,"confirmed":true}',
    ]);
  });
});

describe('organizing', () => {
  const visit = async (name: string) => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name }));
    return user;
  };

  it('never lets every copy of a file be selected', async () => {
    const calls = backend({ folders: [downloads], files: three });
    const user = await visit('Duplicates');
    await user.click(await screen.findByRole('button', { name: 'Find duplicates' }));
    await user.click(await screen.findByRole('button', { name: 'Select all but the oldest' }));
    const boxes = screen.getAllByRole<HTMLButtonElement>('checkbox');
    expect(boxes.map((box) => box.getAttribute('aria-checked'))).toEqual(['false', 'true', 'true']);
    expect(boxes[0]?.disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Trash' }));
    await user.click(await screen.findByRole('button', { name: 'Move 2 files to Recycle Bin' }));
    expect(await screen.findByText('x.txt is the last copy, so Sorty kept it.')).toBeTruthy();
    expect(calls).toContain('duplicates_trash {"ids":[2,3],"confirmed":{"count":2,"bytes":4096}}');
    expect(getHistory().undo.at(-1)?.operations).toEqual([91, 92]);
  });

  it('applies a rule plan only after showing it', async () => {
    const calls = backend({ folders: [downloads] });
    const user = await visit('Rules');
    await screen.findByText(
      '.pdf files with “invoice” in the name not changed for 30 days in Downloads',
    );
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    await screen.findByText('1 file would move (2 KB)');
    expect(calls).toEqual(['rules_plan {}']);
    await user.click(screen.getByRole('button', { name: 'Move 1 file' }));
    await waitFor(() => expect(calls).toContain('rules_apply {"plan":5}'));
  });

  it('undoes single entries from the activity list', async () => {
    const calls = backend({ folders: [downloads] });
    const user = await visit('Activity');
    await screen.findByText('From C:\\In to the Recycle Bin');
    expect(screen.getByText('Undone')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Undo a.pdf' }));
    await waitFor(() => expect(calls).toEqual(['activity_undo {"id":8}']));
  });

  it('clears data only after confirmation, and forgets what could be undone', async () => {
    const calls = backend({ folders: [downloads], files: three });
    const user = userEvent.setup();
    render(<App />);
    await shows('one.txt');
    press('ArrowRight');
    await shows('two.txt');
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(await screen.findByRole('button', { name: 'Clear data' }));
    expect(calls).not.toContain('data_clear {}');
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Clear data' }),
    );
    await waitFor(() => expect(getHistory()).toBe(emptyHistory));
    expect(calls).toContain('data_clear {}');
  });
});

it('reports files a crash left unclear', async () => {
  const unclear = [{ name: 'a.pdf', source: 'C:\\In\\a.pdf', destination: 'E:\\Out\\a.pdf' }];
  backend({ recovery: { resolved: 0, unclear } });
  render(<App />);
  const dialog = await screen.findByRole('dialog', { name: 'Please check these files' });
  expect(within(dialog).getByText('E:\\Out\\a.pdf')).toBeTruthy();
});

it('can change settings from the keyboard', async () => {
  backend({});
  const user = userEvent.setup();
  render(<App />);
  screen.getByRole('button', { name: 'Settings' }).focus();
  await user.keyboard('{Enter}');
  const transparency = screen.getByRole('switch', { name: 'Transparency' });
  transparency.focus();
  await user.keyboard(' ');
  expect(getPreferences().transparency).toBe(false);
});
