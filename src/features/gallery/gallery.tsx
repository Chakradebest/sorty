import { Clock, FolderInput, Pencil, Search, SkipForward, Trash2, Undo2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Button } from '@/components/button';
import { Checkbox } from '@/components/checkbox';
import { ConfirmDialog } from '@/components/dialog';
import { IconButton } from '@/components/icon-button';
import { InlineError } from '@/components/inline-error';
import { Menu, MenuItem, MenuSeparator } from '@/components/menu';
import { Progress } from '@/components/progress';
import { TextField } from '@/components/text-field';
import { useToast } from '@/components/toast';
import { GlassBench } from './glass-bench';

/** Every shared component in every state, for checking them against the design system. */
export default function Gallery() {
  const toast = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [checked, setChecked] = useState(true);
  const [name, setName] = useState('report?.pdf');
  const [last, setLast] = useState('None');

  return (
    <div className="mx-auto flex w-full max-w-180 flex-col gap-8 px-6 py-8">
      <h1 className="font-display text-title font-strong">Components</h1>
      <Section title="Buttons">
        <Button tone="primary">Primary</Button>
        <Button>Neutral</Button>
        <Button tone="quiet">Quiet</Button>
        <Button tone="danger">Danger</Button>
        <Button icon={FolderInput}>With icon</Button>
        <Button busy>Busy</Button>
        <Button disabled>Disabled</Button>
        <IconButton icon={Undo2} label="Undo" shortcut="Ctrl+Z" />
        <IconButton icon={Trash2} label="Move to Recycle Bin" shortcut="Delete" />
      </Section>
      <Section title="Fields">
        <TextField label="Search" hideLabel icon={Search} placeholder="Search" />
        <TextField
          label="File name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          {...(name.includes('?') && { error: 'Names can’t contain “?”.' })}
        />
        <Checkbox checked={checked} onCheckedChange={setChecked}>
          Include subfolders
        </Checkbox>
        <Checkbox checked disabled onCheckedChange={setChecked}>
          Disabled
        </Checkbox>
      </Section>
      <Section title="Overlays">
        <Menu trigger={<Button>Menu</Button>}>
          <MenuItem icon={Pencil} shortcut="F2" onSelect={() => setLast('Rename')}>
            Rename
          </MenuItem>
          <MenuItem icon={FolderInput} shortcut="M" onSelect={() => setLast('Move')}>
            Move
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={Trash2} disabled onSelect={() => setLast('Trash')}>
            Move to Recycle Bin
          </MenuItem>
        </Menu>
        <Button onClick={() => setDialogOpen(true)}>Dialog</Button>
        <Button
          onClick={() =>
            toast.show({
              text: 'Moved report.pdf to the Recycle Bin',
              action: { label: 'Undo', run: () => setLast('Undo') },
            })
          }
        >
          Toast
        </Button>
        <output className="text-text-2">Last action: {last}</output>
      </Section>
      <Section title="Feedback">
        <div className="w-full">
          <Progress value={38} max={214} label="Files reviewed" />
        </div>
        <InlineError>Couldn’t move report.pdf. Another app is using it.</InlineError>
      </Section>
      <Section title="Glass over difficult content">
        <GlassBench
          actions={[
            { icon: Clock, label: 'Later', color: 'text-later' },
            { icon: SkipForward, label: 'Skip' },
            { icon: FolderInput, label: 'Move' },
            { icon: Trash2, label: 'Trash', color: 'text-trash' },
          ]}
        />
      </Section>
      <ConfirmDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title="Move 12 files to the Recycle Bin?"
        confirmLabel="Move 12 files to Recycle Bin"
        tone="danger"
        onConfirm={() => setLast('Confirmed')}
      >
        They take up 48 MB. You can restore them from Activity.
      </ConfirmDialog>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-strong">{title}</h2>
      <div className="flex flex-wrap items-start gap-3">{children}</div>
    </section>
  );
}
