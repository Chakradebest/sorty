import type { LucideIcon } from 'lucide-react';
import { type ComponentProps, useId } from 'react';
import { InlineError } from './inline-error';

interface TextFieldProps extends Omit<ComponentProps<'input'>, 'id'> {
  label: string;
  hideLabel?: boolean;
  icon?: LucideIcon;
  error?: string;
}

export function TextField({ label, hideLabel, icon: Icon, error, ...props }: TextFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'text-caption text-text-2'}>
        {label}
      </label>
      <div className="relative">
        {Icon && (
          <Icon
            aria-hidden
            size={16}
            strokeWidth={1.5}
            className="pointer-events-none absolute inset-y-0 left-2 my-auto text-text-2"
          />
        )}
        <input
          id={id}
          type="text"
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error !== undefined}
          aria-describedby={error !== undefined ? errorId : undefined}
          className={`field h-control w-full rounded-control border bg-surface pr-2 placeholder:text-text-3 disabled:opacity-40 ${Icon ? 'pl-8' : 'pl-2'} ${error !== undefined ? 'border-trash' : 'border-control-line'}`}
          {...props}
        />
      </div>
      {error !== undefined && <InlineError id={errorId}>{error}</InlineError>}
    </div>
  );
}
