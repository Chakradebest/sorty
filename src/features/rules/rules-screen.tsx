import { ArrowRight, Pencil, Plus, Trash2, Workflow } from 'lucide-react';
import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '@/components/button';
import { ConfirmDialog } from '@/components/dialog';
import { EmptyState } from '@/components/empty-state';
import { IconButton } from '@/components/icon-button';
import { Switch } from '@/components/switch';
import { useBatch } from '@/features/batch/use-batch';
import { api } from '@/ipc/client';
import type { Folder } from '@/ipc/generated/Folder';
import type { Rule } from '@/ipc/generated/Rule';
import type { RulePlan } from '@/ipc/generated/RulePlan';
import { formatSize, plural } from '@/lib/format';
import { RuleDialog } from './rule-dialog';

/** Rows of a plan that are drawn. The count above them covers the rest. */
const SHOWN = 200;

/** Says what a rule does, from its conditions. */
export function describeRule({ rule }: Rule, folders: readonly Folder[]): string {
  const types = rule.extensions.map((extension) => `.${extension}`).join(', ');
  const conditions = [
    rule.nameContains && `with “${rule.nameContains}” in the name`,
    rule.minSize > 0 && `of ${formatSize(rule.minSize)} or more`,
    rule.minAgeDays > 0 && `not changed for ${plural(rule.minAgeDays, 'day', 'days')}`,
    rule.folderId !== null &&
      `in ${folders.find(({ id }) => id === rule.folderId)?.name ?? 'a removed folder'}`,
  ].filter((text) => text !== false && text !== '');
  return [types ? `${types} files` : 'Files', ...conditions].join(' ');
}

interface RulesScreenProps {
  folders: readonly Folder[];
  onChange: () => void;
}

export function RulesScreen({ folders, onChange }: RulesScreenProps) {
  const id = useId();
  const [rules, setRules] = useState<readonly Rule[]>();
  const [editing, setEditing] = useState<{ rule?: Rule }>();
  const [deleting, setDeleting] = useState<Rule>();
  const [plan, setPlan] = useState<RulePlan>();

  const load = useCallback(async () => setRules(await api.listRules()), []);
  useEffect(() => void load(), [load]);
  const changed = useCallback(() => {
    setPlan(undefined);
    onChange();
  }, [onChange]);
  const batch = useBatch(changed);

  const apply = async (shown: RulePlan) => {
    try {
      const result = await api.applyRules(shown.id);
      batch.finish('move', result, (files) => `Moved ${files}`, shown.summary.bytes);
    } catch (reason) {
      batch.report(reason);
      setPlan(await api.planRules());
    }
  };

  const dialogs = (
    <>
      {editing && (
        <RuleDialog
          rule={editing.rule}
          folders={folders}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            setPlan(undefined);
            void load();
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== undefined}
        onOpenChange={() => setDeleting(undefined)}
        title="Delete this rule?"
        confirmLabel="Delete rule"
        tone="danger"
        onConfirm={() => {
          if (!deleting) return;
          setPlan(undefined);
          void api.deleteRule(deleting.id).then(load);
        }}
      >
        Files it already moved stay where they are.
      </ConfirmDialog>
      {batch.dialogs}
    </>
  );

  if (!rules) return null;
  if (rules.length === 0) {
    return (
      <>
        <EmptyState
          icon={Workflow}
          title="Let rules sort the obvious files"
          action={
            <Button tone="primary" icon={Plus} onClick={() => setEditing({})}>
              New rule
            </Button>
          }
        >
          For example, move every PDF with “invoice” in its name to one folder. Rules never run by
          themselves: you see what would move, and then decide.
        </EmptyState>
        {dialogs}
      </>
    );
  }
  return (
    <div className="mx-auto w-full max-w-200 px-6 py-6">
      <header className="mb-4 flex items-center gap-2">
        <h1 className="grow font-display text-title font-strong">Rules</h1>
        <Button icon={Plus} onClick={() => setEditing({})}>
          New rule
        </Button>
        <Button tone="primary" onClick={() => void api.planRules().then(setPlan)}>
          Preview
        </Button>
      </header>
      <p className="mb-2 text-text-2">
        Rules apply to files you haven’t decided on yet. If several match, the first one wins.
      </p>
      <ul>
        {rules.map((rule) => (
          <li key={rule.id} className="flex min-h-14 items-center gap-3 border-b border-line py-2">
            <Switch
              aria-labelledby={`${id}-${rule.id}`}
              checked={rule.rule.enabled}
              onCheckedChange={(enabled) => {
                setPlan(undefined);
                void api.saveRule(rule.id, { ...rule.rule, enabled }).then(load);
              }}
            />
            <div className="min-w-0 grow">
              <div id={`${id}-${rule.id}`} className="break-words">
                {describeRule(rule, folders)}
              </div>
              <div className="truncate text-caption text-text-2">
                Move to {rule.destination.path}
              </div>
            </div>
            <IconButton icon={Pencil} label="Change rule" onClick={() => setEditing({ rule })} />
            <IconButton icon={Trash2} label="Delete rule" onClick={() => setDeleting(rule)} />
          </li>
        ))}
      </ul>

      {plan && (
        <section aria-labelledby={`${id}-plan`} className="mt-8">
          <header className="mb-2 flex items-center gap-2">
            <h2 id={`${id}-plan`} role="status" className="grow font-strong">
              {plan.summary.count === 0
                ? 'No files match right now'
                : `${plural(plan.summary.count, 'file', 'files')} would move (${formatSize(plan.summary.bytes)})`}
            </h2>
            {plan.summary.count > 0 && (
              <Button tone="primary" onClick={() => void apply(plan)}>
                Move {plural(plan.summary.count, 'file', 'files')}
              </Button>
            )}
          </header>
          <ul>
            {plan.moves.slice(0, SHOWN).map((move) => (
              <li key={move.id} className="border-b border-line py-2">
                <div className="truncate">{move.name}</div>
                <div className="flex items-center gap-2 text-caption text-text-2">
                  <span className="truncate">{move.source}</span>
                  <ArrowRight aria-label="to" size={12} className="shrink-0" />
                  <span className="truncate">{move.destination}</span>
                </div>
              </li>
            ))}
          </ul>
          {plan.moves.length > SHOWN && (
            <p className="py-3 text-text-2">
              And {plural(plan.moves.length - SHOWN, 'more file', 'more files')}.
            </p>
          )}
        </section>
      )}
      {dialogs}
    </div>
  );
}
