import { Check } from 'lucide-react';
import { Checkbox as Radix } from 'radix-ui';
import { type ReactNode, useId } from 'react';

interface CheckboxProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
}

export function Checkbox({ checked, onCheckedChange, disabled = false, children }: CheckboxProps) {
  const id = useId();
  return (
    <div className="flex min-h-control items-center gap-2">
      <Radix.Root
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onCheckedChange(next === true)}
        className="inline-flex size-4 shrink-0 items-center justify-center rounded-small border border-control-line disabled:opacity-40 bg-surface data-[state=checked]:border-accent data-[state=checked]:bg-accent"
      >
        <Radix.Indicator className="text-on-accent">
          <Check aria-hidden size={12} strokeWidth={2.5} />
        </Radix.Indicator>
      </Radix.Root>
      <label htmlFor={id} className="min-w-0">
        {children}
      </label>
    </div>
  );
}
