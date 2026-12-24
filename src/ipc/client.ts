import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { inboxOf, type Source } from '@/features/review/session';
import { appWindow } from '@/lib/window';
import type { ActivityEntry } from './generated/ActivityEntry';
import type { AppError } from './generated/AppError';
import type { BatchResult } from './generated/BatchResult';
import type { Destination } from './generated/Destination';
import type { DuplicateGroup } from './generated/DuplicateGroup';
import type { DuplicateProgress } from './generated/DuplicateProgress';
import type { EngineSettings } from './generated/EngineSettings';
import type { FileGroup } from './generated/FileGroup';
import type { FilePage } from './generated/FilePage';
import type { FileQuery } from './generated/FileQuery';
import type { FileType } from './generated/FileType';
import type { Folder } from './generated/Folder';
import type { FolderSizeEvent } from './generated/FolderSizeEvent';
import type { InvalidName } from './generated/InvalidName';
import type { ListOrder } from './generated/ListOrder';
import type { LiveGlassLook } from './generated/LiveGlassLook';
import type { Recovery } from './generated/Recovery';
import type { ReviewQueue } from './generated/ReviewQueue';
import type { Rule } from './generated/Rule';
import type { RuleInput } from './generated/RuleInput';
import type { RulePlan } from './generated/RulePlan';
import type { ScanEvent } from './generated/ScanEvent';
import type { Subfolder } from './generated/Subfolder';
import type { Summary } from './generated/Summary';
import type { TextPreview } from './generated/TextPreview';
import type { WallpaperView } from './generated/WallpaperView';

/** Every call to the backend goes through here. Commands reject with an AppError. */
export const api = {
  listFolders: () => invoke<Folder[]>('folders_list'),
  /** Opens the folder picker. Resolves to null if the user cancels. */
  addFolder: () => invoke<Folder | null>('folder_add'),
  addHomeFolder: () => invoke<Folder | null>('folder_add_confirmed'),
  removeFolder: (id: number) => invoke<void>('folder_remove', { id }),
  rescanFolder: (id: number) => invoke<void>('folder_rescan', { id }),

  reviewQueue: (source: Source, skipped: readonly number[], first: number | null) =>
    invoke<ReviewQueue>('review_queue', {
      query: source === 'later' ? inboxOf(null) : source,
      later: source === 'later',
      skipped,
      first,
    }),
  decide: (id: number, choice: 'keep' | 'later') => invoke<number>('file_decide', { id, choice }),
  /** Without a name, the file keeps its own. */
  moveFile: (id: number, destination: number, name: string | null) =>
    invoke<number>('file_move', { id, destination, name }),
  renameFile: (id: number, name: string) => invoke<number>('file_rename', { id, name }),
  trashFile: (id: number) => invoke<number>('file_trash', { id }),
  undo: () => invoke<number | null>('undo'),
  redo: () => invoke<number | null>('redo'),

  checkName: (name: string) => invoke<InvalidName | null>('name_check', { name }),
  recentDestinations: () => invoke<Destination[]>('destinations_recent'),
  /** Opens the folder picker. Resolves to null if the user cancels. */
  pickDestination: () => invoke<Destination | null>('destination_pick'),
  /** Programs are refused with `is_program` unless `confirmed`. */
  openFile: (id: number, confirmed: boolean) => invoke<void>('file_open', { id, confirmed }),
  revealFile: (id: number) => invoke<void>('file_reveal', { id }),
  /** Resolves to null if the file isn't text after all. */
  textPreview: (id: number, download: boolean) =>
    invoke<TextPreview | null>('text_preview', { id, download }),
  listFiles: (query: FileQuery, order: ListOrder, offset: number) =>
    invoke<FilePage>('files_page', { query, order, offset }),
  /** Of the whole list, in its order. */
  listGroups: (query: FileQuery, order: ListOrder) =>
    invoke<FileGroup[]>('files_groups', { query, order }),
  allFileIds: (query: FileQuery) => invoke<number[]>('files_ids', { query }),
  subfolders: (folderId: number, within: string) =>
    invoke<Subfolder[]>('subfolders', { folderId, within }),
  /** Sizes arrive as events, see `onFolderSize`. Resolves when all are done. */
  measureFolders: (folderId: number, within: string) =>
    invoke<void>('folder_sizes', { folderId, within }),
  stopMeasuring: () => invoke<void>('folder_sizes_stop'),
  fileTypes: (folderId: number | null) => invoke<FileType[]>('file_types', { folderId }),

  /** `confirmed` has to be the summary the user agreed to. */
  summarize: (ids: readonly number[]) => invoke<Summary>('files_summary', { ids }),
  trashFiles: (ids: readonly number[], confirmed: Summary) =>
    invoke<BatchResult>('files_trash', { ids, confirmed }),
  moveFiles: (ids: readonly number[], destination: number, confirmed: Summary) =>
    invoke<BatchResult>('files_move', { ids, destination, confirmed }),
  trashDuplicates: (ids: readonly number[], confirmed: Summary) =>
    invoke<BatchResult>('duplicates_trash', { ids, confirmed }),

  listActivity: (before: number | null) => invoke<ActivityEntry[]>('activity_page', { before }),
  undoActivity: (id: number) => invoke<void>('activity_undo', { id }),

  findDuplicates: () => invoke<DuplicateGroup[]>('duplicates_find'),
  cancelDuplicates: () => invoke<void>('duplicates_cancel'),

  listRules: () => invoke<Rule[]>('rules_list'),
  saveRule: (id: number | null, rule: RuleInput) => invoke<number>('rule_save', { id, rule }),
  deleteRule: (id: number) => invoke<void>('rule_delete', { id }),
  planRules: () => invoke<RulePlan>('rules_plan'),
  applyRules: (plan: number) => invoke<BatchResult>('rules_apply', { plan }),

  /** Keeps a choice of the interface. See lib/memory.ts. */
  remember: (key: string, value: string) => invoke<void>('memory_save', { key, value }),
  getSettings: () => invoke<EngineSettings>('settings_get'),
  setSettings: (settings: EngineSettings) => invoke<void>('settings_set', { settings }),
  setIncludeSubfolders: (id: number, include: boolean) =>
    invoke<void>('folder_set_subfolders', { id, include }),
  /** Resolves to false where what is behind the window can't be shown. */
  setLiveGlass: (look: LiveGlassLook | null) => invoke<boolean>('live_glass', { look }),
  wallpaper: () => invoke<WallpaperView | null>('wallpaper_get'),
  getIcon: () => invoke<string>('icon_get'),
  setIcon: (name: string) => invoke<void>('icon_set', { name }),
  clearData: () => invoke<void>('data_clear'),
  recoveryReport: () => invoke<Recovery>('recovery_report'),
};

/** Address of a file's contents, for the preview elements. */
export function contentUrl(id: number, download = false): string {
  return convertFileSrc(String(id), 'sorty-preview') + (download ? '?download' : '');
}

/** Address of the desktop's wallpaper. */
export function wallpaperUrl(version: number): string {
  return `${convertFileSrc('wallpaper', 'sorty-preview')}?${version}`;
}

/** Address of Windows' thumbnail for a file, or its icon. */
export function pictureUrl(id: number): string {
  return `${convertFileSrc(String(id), 'sorty-preview')}/picture`;
}

function on<Payload>(event: string, handler: (payload: Payload) => void): () => void {
  const listening = appWindow?.listen<Payload>(event, ({ payload }) => handler(payload));
  return () => void listening?.then((stop) => stop());
}

export const onScan = (handler: (event: ScanEvent) => void) => on('scan', handler);
export const onFolderSize = (handler: (size: FolderSizeEvent) => void) =>
  on('folder-size', handler);
export const onDuplicateProgress = (handler: (progress: DuplicateProgress) => void) =>
  on('duplicates', handler);

export function toAppError(error: unknown): AppError {
  if (typeof error === 'object' && error !== null && 'code' in error) return error as AppError;
  return { code: 'internal', detail: String(error) };
}
