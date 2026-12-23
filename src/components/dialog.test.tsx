import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { Button } from './button';
import { ConfirmDialog } from './dialog';

afterEach(cleanup);

function Example({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Move 2 files?"
        confirmLabel="Move 2 files"
        onConfirm={onConfirm}
      >
        Details
      </ConfirmDialog>
    </>
  );
}

it('focuses Cancel, so Enter never confirms by accident, and returns focus', async () => {
  const user = userEvent.setup();
  const onConfirm = vi.fn();
  render(<Example onConfirm={onConfirm} />);

  await user.click(screen.getByRole('button', { name: 'Open' }));
  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));

  await user.keyboard('{Enter}');
  expect(onConfirm).not.toHaveBeenCalled();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  await vi.waitFor(() =>
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open' })),
  );
});
