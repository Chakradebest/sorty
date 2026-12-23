import type { AppError } from '@/ipc/generated/AppError';
import { system } from '@/lib/system';

export function folderErrorMessage(error: AppError): string {
  switch (error.code) {
    case 'folder_unavailable':
      return 'Couldn’t open that folder. It may have been moved or disconnected.';
    case 'whole_drive':
      return 'Choose a folder instead of a whole drive.';
    case 'system_folder':
      return `That folder belongs to ${system.name} or your apps, so Sorty leaves it alone.`;
    case 'already_added':
      return `That folder is already part of ${error.name}.`;
    case 'contains_added':
      return `That folder contains ${error.name}. Remove ${error.name} from Sorty first.`;
    case 'internal':
      return `Couldn’t do that. ${error.detail}`;
    default:
      return 'Couldn’t do that. Nothing has changed.';
  }
}
