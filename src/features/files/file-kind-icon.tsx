import { File, FileText, Film, Image, type LucideIcon, Music } from 'lucide-react';
import type { PreviewKind } from '@/ipc/generated/PreviewKind';

const icons: Record<PreviewKind, LucideIcon> = {
  image: Image,
  pdf: FileText,
  video: Film,
  audio: Music,
  text: FileText,
  other: File,
};

export function FileKindIcon({ kind }: { kind: PreviewKind }) {
  const Icon = icons[kind];
  return <Icon aria-hidden size={16} strokeWidth={1.5} className="shrink-0 text-text-2" />;
}
