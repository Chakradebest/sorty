import { Check, ChevronDown } from 'lucide-react';
import { Select as Radix } from 'radix-ui';
import { Glass } from './glass';

interface SelectProps<Value extends string> {
  value: Value;
  options: readonly { value: Value; label: string }[];
  onValueChange: (value: Value) => void;
  disabled?: boolean;
  'aria-labelledby': string;
}

export function Select<Value extends string>({
  value,
  options,
  onValueChange,
  disabled = false,
  'aria-labelledby': labelledBy,
}: SelectProps<Value>) {
  return (
    <Radix.Root
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        const option = options.find((candidate) => candidate.value === next);
        if (option) onValueChange(option.value);
      }}
    >
      <Radix.Trigger
        aria-labelledby={labelledBy}
        data-liquid
        className="control inline-flex h-control min-w-44 items-center justify-between gap-2 rounded-control border border-control-line bg-surface px-3 transition-colors duration-instant enabled:hover:bg-hover disabled:opacity-40"
      >
        <Radix.Value />
        <ChevronDown aria-hidden size={16} strokeWidth={1.5} className="text-text-2" />
      </Radix.Trigger>
      <Radix.Portal>
        <Radix.Content position="popper" sideOffset={4} collisionPadding={8} asChild>
          <Glass
            part="menus"
            material="frosted"
            className="pop z-50 min-w-(--radix-select-trigger-width) rounded-card p-1.5 [--pop-origin:var(--radix-select-content-transform-origin)]"
          >
            <Radix.Viewport>
              {options.map((option) => (
                <Radix.Item
                  key={option.value}
                  value={option.value}
                  className="flex h-control items-center justify-between gap-4 rounded-control px-2 outline-none data-highlighted:bg-hover"
                >
                  <Radix.ItemText>{option.label}</Radix.ItemText>
                  <Radix.ItemIndicator>
                    <Check aria-hidden size={16} strokeWidth={1.5} />
                  </Radix.ItemIndicator>
                </Radix.Item>
              ))}
            </Radix.Viewport>
          </Glass>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
