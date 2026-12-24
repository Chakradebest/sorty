import type { ReviewGroup } from '@/ipc/generated/ReviewGroup';
import type { ReviewOrder } from '@/ipc/generated/ReviewOrder';

/** Named here once, for the menu and for Settings. */
export const reviewOrders: readonly { value: ReviewOrder; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'largest', label: 'Largest first' },
  { value: 'smallest', label: 'Smallest first' },
  { value: 'name', label: 'By name' },
];

export const reviewGroups: readonly { value: ReviewGroup; label: string }[] = [
  { value: 'none', label: 'Nothing' },
  { value: 'folder', label: 'Files in the same folder' },
  { value: 'kind', label: 'Files of the same kind' },
];
