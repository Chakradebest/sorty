import { useEffect, useState } from 'react';
import { Button } from '@/components/button';
import { Modal } from '@/components/modal';
import { useToast } from '@/components/toast';
import { api } from '@/ipc/client';
import type { UnclearFile } from '@/ipc/generated/UnclearFile';
import { plural } from '@/lib/format';

/** After a crash, says what happened to the files that were being changed. */
export function RecoveryDialog() {
  const toast = useToast();
  const [unclear, setUnclear] = useState<readonly UnclearFile[]>([]);

  useEffect(() => {
    // The backend answers this once, so a second request finds nothing.
    void api.recoveryReport().then((report) => {
      if (report.unclear.length > 0) setUnclear(report.unclear);
      else if (report.resolved > 0) {
        toast.show({ text: 'Sorty closed during an action. Your files are all accounted for.' });
      }
    });
  }, [toast]);

  if (unclear.length === 0) return null;
  const close = () => setUnclear([]);
  return (
    <Modal open onOpenChange={close} title="Please check these files">
      <p className="text-text-2">
        Sorty closed while it was moving {plural(unclear.length, 'file', 'files')}, and can’t tell
        how far it got. Nothing was deleted. The file may be in either place, or in both.
      </p>
      <ul className="mt-2 flex max-h-72 flex-col gap-3 overflow-y-auto">
        {unclear.map((file) => (
          <li key={file.source} className="break-words select-text">
            <div className="font-strong">{file.name}</div>
            <div className="text-caption text-text-2">{file.source}</div>
            {file.destination && <div className="text-caption text-text-2">{file.destination}</div>}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end">
        <Button tone="primary" onClick={close}>
          Done
        </Button>
      </div>
    </Modal>
  );
}
