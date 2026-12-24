import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/button';
import { ConfirmDialog } from '@/components/dialog';
import { Select } from '@/components/select';
import { Switch } from '@/components/switch';
import { reviewGroups, reviewOrders } from '@/features/review/orders';
import { emptyHistory, updateHistory } from '@/features/review/session';
import { api } from '@/ipc/client';
import type { EngineSettings as Settings } from '@/ipc/generated/EngineSettings';
import { system } from '@/lib/system';
import { Setting } from './setting';

/** Settings that the backend keeps, because they change what it does. */
export function EngineSettings({ onCleared }: { onCleared: () => void }) {
  const id = useId();
  const [settings, setSettings] = useState<Settings>();
  const [clearing, setClearing] = useState(false);
  useEffect(() => void api.getSettings().then(setSettings), []);

  if (!settings) return null;
  const change = (part: Partial<Settings>) => {
    const next = { ...settings, ...part };
    setSettings(next);
    void api.setSettings(next);
  };
  return (
    <>
      <Setting id={`${id}-order`} label="Order of files to review">
        <Select
          aria-labelledby={`${id}-order`}
          value={settings.order}
          options={reviewOrders}
          onValueChange={(order) => change({ order })}
        />
      </Setting>
      <Setting id={`${id}-group`} label="Keep together while reviewing">
        <Select
          aria-labelledby={`${id}-group`}
          value={settings.group}
          options={reviewGroups}
          onValueChange={(group) => change({ group })}
        />
      </Setting>
      <Setting
        id={`${id}-hidden`}
        label="Include hidden files"
        hint={`Files that belong to ${system.name} itself always stay out.`}
      >
        <Switch
          aria-labelledby={`${id}-hidden`}
          aria-describedby={`${id}-hidden-hint`}
          checked={settings.includeHidden}
          onCheckedChange={(includeHidden) => change({ includeHidden })}
        />
      </Setting>
      <h2 className="mt-8 mb-1 font-strong">Sorty’s data</h2>
      <Setting
        id={`${id}-clear`}
        label="Start over"
        hint="Forgets your folders, decisions, rules and activity. Your files don’t change."
      >
        <Button onClick={() => setClearing(true)}>Clear data</Button>
      </Setting>
      <ConfirmDialog
        open={clearing}
        onOpenChange={setClearing}
        title="Clear everything Sorty remembers?"
        confirmLabel="Clear data"
        tone="danger"
        onConfirm={() =>
          void api.clearData().then(async () => {
            updateHistory(() => emptyHistory);
            setSettings(await api.getSettings());
            onCleared();
          })
        }
      >
        Your files stay where they are, but moves you made before this can’t be undone in Sorty
        anymore. This can’t be undone either.
      </ConfirmDialog>
    </>
  );
}
