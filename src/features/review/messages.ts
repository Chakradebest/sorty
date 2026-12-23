import type { AppError } from '@/ipc/generated/AppError';
import type { InvalidName } from '@/ipc/generated/InvalidName';
import { system } from '@/lib/system';

/** What went wrong, and that the file is safe where that could be in doubt. */
export function fileErrorMessage(error: AppError, name: string): string {
  switch (error.code) {
    case 'file_changed':
      return `${name} has changed since. Here it is as it is now.`;
    case 'file_missing':
      return `${name} is no longer there.`;
    case 'in_use':
      return `Another app is using ${name}. Nothing has changed.`;
    case 'access_denied':
      return `${system.name} didn’t allow that for ${name}. Nothing has changed.`;
    case 'already_there':
      return `${name} is already in that folder.`;
    case 'no_recycle_bin':
      return `This drive has no ${system.trash}, so Sorty left ${name} where it is.`;
    case 'recycle_bin_off':
      return `The ${system.trash} is turned off for this drive, so Sorty left ${name} where it is.`;
    case 'too_large_for_recycle_bin':
      return `${name} is too large for the ${system.trash}, so Sorty left it where it is.`;
    case 'cannot_recycle':
      return `${system.name} couldn’t move ${name} to the ${system.trash}. It’s still where it was.`;
    case 'not_enough_space':
      return `There isn’t enough space for ${name} there. It’s still where it was.`;
    case 'too_large_for_drive':
      return `That drive can’t hold a file as large as ${name}. It’s still where it was.`;
    case 'copy_mismatch':
      return `The copy of ${name} had errors, so Sorty removed it and kept the original.`;
    case 'last_copy':
      return `${name} is the last copy, so Sorty kept it.`;
    case 'name_taken':
      return `A file named ${name} is already there, so this one stayed.`;
    case 'folder_unavailable':
      return 'That folder isn’t available. Nothing has moved.';
    case 'undo_name_taken':
      return `Couldn’t put ${name} back. Another file has its name now.`;
    case 'undo_not_in_recycle_bin':
      return `Couldn’t put ${name} back. It’s no longer in the ${system.trash}.`;
    case 'undo_file_moved':
      return `Couldn’t put ${name} back. It’s no longer where Sorty moved it.`;
    case 'undo_folder_missing':
      return `Couldn’t put ${name} back. Its folder no longer exists.`;
    case 'internal':
      return `Couldn’t do that. ${error.detail}`;
    default:
      return 'Couldn’t do that. Nothing has changed.';
  }
}

export function nameProblemMessage(problem: InvalidName): string {
  switch (problem.kind) {
    case 'empty':
      return 'Enter a name.';
    case 'character':
      return `Names can’t contain ${problem.character}`;
    case 'reserved':
      return `${system.name} reserves this name.`;
    case 'ending':
      return 'Names can’t end with a dot or a space.';
    case 'too_long':
      return 'This name is too long.';
  }
}
