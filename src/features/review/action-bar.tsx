import { Check, Clock, FolderInput, type LucideIcon, SkipForward, Trash2 } from 'lucide-react';
import type { ComponentProps } from 'react';
import { GlassBar, type Lit } from '@/components/glass-bar';
import { Tooltip } from '@/components/tooltip';
import type { Destination } from '@/ipc/generated/Destination';
import { DestinationMenu } from './destination-menu';
import type { Tone } from './previews/tone';

interface ActionBarProps {
  busy: boolean;
  /** Of what lies under the bar. */
  tone: Tone | undefined;
  /** As for GlassBar. */
  tint: number | undefined;
  shade: number | undefined;
  /** Where the file being dragged is heading. */
  lit: Lit | null;
  /** Files here are already set aside, so putting one off is all there is. */
  isLater: boolean;
  onKeep: () => void;
  onLater: () => void;
  onSkip: () => void;
  onTrash: () => void;
  /** `null` while the menu is closed. */
  destinations: readonly Destination[] | null;
  onOpenMove: () => void;
  onCloseMove: () => void;
  onMove: (destination: Destination) => void;
  onPickDestination: () => void;
}

export function ActionBar({
  busy,
  tone,
  tint,
  shade,
  lit,
  isLater,
  onKeep,
  onLater,
  onSkip,
  onTrash,
  destinations,
  onOpenMove,
  onCloseMove,
  onMove,
  onPickDestination,
}: ActionBarProps) {
  return (
    <GlassBar label="Decide" busy={busy} tone={tone} tint={tint} shade={shade} lit={lit}>
      {isLater ? (
        <ActionButton
          icon={Clock}
          color="text-later"
          label="Later"
          shortcut="←"
          onClick={onLater}
        />
      ) : (
        <>
          <ActionButton
            icon={Clock}
            color="text-later"
            label="Later"
            shortcut="←"
            onClick={onLater}
          />
          <ActionButton icon={SkipForward} label="Skip" shortcut="↑" onClick={onSkip} />
        </>
      )}
      <DestinationMenu
        destinations={destinations}
        onOpen={onOpenMove}
        onClose={onCloseMove}
        onChoose={onMove}
        onPick={onPickDestination}
        trigger={<ActionButton icon={FolderInput} label="Move" shortcut="M" />}
      />
      <ActionButton
        icon={Trash2}
        color="text-trash"
        label="Trash"
        shortcut="Delete"
        onClick={onTrash}
      />
      <span aria-hidden className="mx-2 h-6 w-px bg-line" />
      <ActionButton icon={Check} color="text-keep" label="Keep" shortcut="→" onClick={onKeep} />
    </GlassBar>
  );
}

export interface ActionButtonProps extends ComponentProps<'button'> {
  icon: LucideIcon;
  color?: string;
  label: string;
  shortcut?: string;
}

/** For use in a GlassBar, whose droplet shows hovering and pressing. */
export function ActionButton({
  icon: Icon,
  color = '',
  label,
  shortcut,
  ...props
}: ActionButtonProps) {
  return (
    <Tooltip label={label} {...(shortcut !== undefined && { shortcut })}>
      <button type="button" data-drop={label.toLowerCase()} className="action-button" {...props}>
        <Icon aria-hidden size={20} strokeWidth={1.5} className={color} />
        <span className="action-label">{label}</span>
      </button>
    </Tooltip>
  );
}
