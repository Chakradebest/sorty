import { useId } from 'react';
import { iconGroups, iconUrl } from '@/themes/icons';
import { chooseIcon, useIcon } from '@/themes/use-icon';

export function IconPicker() {
  const chosen = useIcon();
  const name = useId();
  return (
    <fieldset>
      <legend className="sr-only">App icon</legend>
      {iconGroups.map((group) => (
        <div key={group.name} className="pt-4">
          <h3 className="pb-2 text-caption text-text-2">{group.name}</h3>
          <div className="grid grid-cols-7 gap-2">
            {Object.entries(group.icons).map(([id, label]) => (
              <label
                key={id}
                className="relative flex cursor-default flex-col items-center gap-1.5"
              >
                <input
                  type="radio"
                  name={name}
                  className="peer sr-only"
                  checked={chosen === id}
                  onChange={() => chooseIcon(id)}
                />
                <span
                  data-liquid
                  className="rounded-card p-1 transition-colors duration-instant hover:bg-hover peer-checked:bg-selected peer-checked:outline-2 peer-checked:outline-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
                >
                  <img src={iconUrl(id)} alt="" draggable={false} className="size-14" />
                </span>
                <span className="text-center text-caption">{label}</span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}
