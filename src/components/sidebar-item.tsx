import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Tooltip } from './tooltip';

interface SidebarItemProps extends Omit<ComponentProps<'button'>, 'onSelect' | 'color'> {
  icon: LucideIcon;
  label: string;
  selected: boolean;
  /** Shown on the right. `label` is what screen readers say for it. */
  detail?: { text: string; label: string };
  onSelect: () => void;
  /** False for something that acts instead of opening a page. */
  isPlace?: boolean;
  /** Of the icon, for folders that were given one. */
  color?: string | undefined;
  /** Only a round icon, for the narrow sidebar. The label comes in a tip. */
  compact?: boolean;
  /** Tells folders apart where their names aren't shown. */
  initial?: string | undefined;
}

export function SidebarItem({
  icon: Icon,
  label,
  selected,
  detail,
  onSelect,
  isPlace = true,
  color,
  compact = false,
  initial,
  ...props
}: SidebarItemProps) {
  const item = (
    <button
      {...props}
      type="button"
      aria-current={selected ? 'page' : undefined}
      data-flow={isPlace ? (selected ? 'on' : 'off') : undefined}
      data-liquid={isPlace ? undefined : ''}
      onClick={onSelect}
      className={`nav-item relative flex w-full items-center rounded-control transition-colors duration-instant hover:bg-hover active:bg-pressed aria-[current=page]:bg-hover aria-[current=page]:font-strong ${compact ? 'mx-auto size-11 justify-center' : 'h-9 gap-3 px-3 text-left'}`}
    >
      {selected && (
        <span
          aria-hidden
          className="nav-mark absolute inset-y-0 left-0 my-auto h-4 w-0.75 rounded-full bg-accent forced-colors:bg-system-highlight"
        />
      )}
      <Icon
        aria-hidden
        size={compact ? (initial ? 24 : 20) : 16}
        strokeWidth={1.5}
        className="shrink-0"
        {...(color && { fill: color, stroke: color })}
      />
      {compact && initial && (
        <span aria-hidden className={`folder-initial ${color ? 'text-swatch-mark' : ''}`}>
          {initial}
        </span>
      )}
      <span className={compact ? 'sr-only' : 'grow truncate'}>{label}</span>
      {detail && (
        <>
          <span
            aria-hidden
            className={`text-caption font-regular text-text-2 tabular-nums ${compact ? 'hidden' : ''}`}
          >
            {detail.text}
          </span>
          <span className="sr-only">, {detail.label}</span>
        </>
      )}
    </button>
  );
  if (!compact) return item;
  return (
    <Tooltip side="right" label={detail ? `${label} · ${detail.label}` : label}>
      {item}
    </Tooltip>
  );
}
