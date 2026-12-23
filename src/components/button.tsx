import { cva, type VariantProps } from 'class-variance-authority';
import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';
import { Spinner } from './spinner';

const button = cva(
  'control inline-flex h-control shrink-0 items-center justify-center gap-2 rounded-control border px-3 font-strong transition-colors duration-instant disabled:opacity-40 aria-busy:pointer-events-none',
  {
    variants: {
      tone: {
        primary: 'border-transparent bg-primary text-on-primary enabled:hover:bg-primary-hover',
        neutral: 'border-control-line enabled:hover:bg-hover enabled:active:bg-pressed',
        quiet: 'border-transparent enabled:hover:bg-hover enabled:active:bg-pressed',
        danger:
          'border-transparent bg-trash text-on-trash enabled:hover:opacity-90 enabled:active:opacity-80',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof button> {
  icon?: LucideIcon;
  /** Shows a spinner and ignores clicks. The label and width stay the same. */
  busy?: boolean;
}

export function Button({
  tone,
  icon: Icon,
  busy = false,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      data-liquid
      data-tone={tone ?? 'neutral'}
      aria-busy={busy}
      className={button({ tone, className })}
      {...props}
    >
      {busy ? <Spinner /> : Icon && <Icon aria-hidden size={16} strokeWidth={1.5} />}
      {children}
    </button>
  );
}
