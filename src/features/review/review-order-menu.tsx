import { ArrowDownUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { IconButton } from '@/components/icon-button';
import { Menu, MenuChoice, MenuSeparator, MenuSwitch } from '@/components/menu';
import { api } from '@/ipc/client';
import type { EngineSettings } from '@/ipc/generated/EngineSettings';
import { setPreferences, usePreferences } from '@/lib/preferences';
import { reviewGroups, reviewOrders } from './orders';

interface ReviewOrderMenuProps {
  /** Whether there are folders inside, which can be left out. */
  hasInside: boolean;
  onChange: () => void;
}

/** In what order files come up, one by one. The same choice is in Settings. */
export function ReviewOrderMenu({ hasInside, onChange }: ReviewOrderMenuProps) {
  const { insideFolders } = usePreferences();
  const [settings, setSettings] = useState<EngineSettings>();
  useEffect(() => void api.getSettings().then(setSettings), []);
  const change = async (part: Partial<EngineSettings>) => {
    if (!settings) return;
    const next = { ...settings, ...part };
    setSettings(next);
    await api.setSettings(next);
    onChange();
  };
  return (
    <Menu align="end" trigger={<IconButton icon={ArrowDownUp} label="Sort and group" />}>
      {settings && (
        <>
          <MenuChoice
            label="Start with"
            value={settings.order}
            options={reviewOrders}
            onChange={(order) => void change({ order })}
          />
          <MenuSeparator />
          <MenuChoice
            label="Keep together"
            value={settings.group}
            options={reviewGroups}
            onChange={(group) => void change({ group })}
          />
        </>
      )}
      {hasInside && (
        <>
          <MenuSeparator />
          <MenuSwitch
            checked={insideFolders}
            onChange={(checked) => setPreferences({ insideFolders: checked })}
          >
            Also files inside folders
          </MenuSwitch>
        </>
      )}
    </Menu>
  );
}
