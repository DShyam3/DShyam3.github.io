import { useEffect, useMemo, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { PillCardContent } from '@/components/ui/pill-card';
import { useToast } from '@/hooks/use-toast';
import type { PackageBenefit, PackageBenefitKind } from '@/lib/finance/types';
import { cn } from '@/lib/utils';
import { useFinanceData } from '../../FinanceDataContext';
import { benefitValueOf } from '../../finance-calcs';
import { BENEFIT_KINDS, BENEFIT_PRESETS, formatGBPNoPence } from '../../surfaces/tax-income-helpers';
import { packageDraftOf, packageItemFromDraft, withPackageItem, type PackageDraft } from './package-model';
import { Group, Pick, Row, Segmented, aria } from './SetupSheet';

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const BUTTON = cn('inline-flex min-h-11 items-center rounded-full px-4 text-sm', FOCUS);
const TYPES: { key: PackageBenefit['type']; label: string }[] = [
  { key: 'monetary', label: '£ a year' },
  { key: 'percentage', label: '% of salary' },
];
const KINDS = BENEFIT_KINDS.map(k => ({ key: k.key as PackageBenefitKind, label: k.label }));
const PRESETS = [{ key: 'none', label: 'Nothing, start blank' }, ...BENEFIT_PRESETS.filter(p => p.key !== 'custom').map(p => ({ key: p.key, label: p.name }))];

/** What the sheet edits: a stored package item, or a new one. */
export type PackageTarget = PackageBenefit | 'new';

function PackageBody({ target, onClose, onDelete }: {
  target: PackageTarget;
  onClose: () => void;
  onDelete: (b: PackageBenefit) => void;
}) {
  const { settings, setSettings, saveDataToSupabase } = useFinanceData();
  const { toast } = useToast();
  const editing = target === 'new' ? null : target;
  const [draft, setDraft] = useState<PackageDraft>(() => packageDraftOf(editing));
  const [preset, setPreset] = useState('none');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newId] = useState(() => `benefit_${Date.now()}`);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);

  const result = useMemo(() => packageItemFromDraft(draft, editing, editing?.id ?? newId), [draft, editing, newId]);
  const errorFor = (key: 'name' | 'amount') => (tried || draft[key] !== '' ? result.errors?.[key] : undefined);
  const set = <K extends keyof PackageDraft>(key: K) => (value: PackageDraft[K]) => setDraft(d => ({ ...d, [key]: value }));
  const worth = result.item ? benefitValueOf(result.item, settings.grossSalary) : null;

  const pickPreset = (key: string) => {
    setPreset(key);
    const p = BENEFIT_PRESETS.find(x => x.key === key);
    if (p) setDraft({ name: p.name, amount: p.amount, type: p.type, kind: p.kind });
  };

  const save = async () => {
    setTried(true);
    if (!result.item || saving) return;
    const updated = { ...settings, packageBenefits: withPackageItem(settings.packageBenefits ?? [], result.item) };
    setSaving(true);
    try {
      // A failed save has its own toast; the sheet stays open to try again.
      if (!await saveDataToSupabase('settings', updated)) return;
      setSettings(current => (current === settings ? updated : current));
      toast({ title: editing ? 'Package item saved' : 'Package item added' });
      if (live.current) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SheetHeader className="pr-10 text-left">
        <SheetTitle>{editing ? 'Edit package item' : 'Add a package item'}</SheetTitle>
        <SheetDescription>A bonus, allowance or benefit on top of salary.</SheetDescription>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto [container-type:inline-size]">
        <Group title="Item">
          {!editing && (
            <Row label="Start from">
              <Pick label="Start from a common item" value={preset} options={PRESETS} onChange={pickPreset} />
            </Row>
          )}
          <Row label="Name" htmlFor="package-name" msg={errorFor('name')} error>
            <Input {...aria('package-name', undefined, errorFor('name'))} value={draft.name} onChange={e => set('name')(e.target.value)} className="min-h-11 min-w-0 flex-1" />
          </Row>
          <Row label="Counted as">
            <Segmented label="Counted as" value={draft.type} options={TYPES} onChange={set('type')} />
          </Row>
          <Row
            label="Amount"
            htmlFor="package-amount"
            msg={errorFor('amount') ?? (worth !== null ? `${formatGBPNoPence(worth)} a year${draft.type === 'percentage' ? ' at your salary' : ''}` : undefined)}
            error={!!errorFor('amount')}
          >
            <span className="relative">
              {draft.type === 'monetary' && <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm">£</span>}
              <Input
                {...aria('package-amount', worth !== null ? 'worth' : undefined, errorFor('amount'))}
                inputMode="decimal"
                value={draft.amount}
                onChange={e => set('amount')(e.target.value)}
                className={cn('min-h-11 w-32 text-right tabular-nums', draft.type === 'monetary' ? 'pl-7' : 'pr-7')}
              />
              {draft.type === 'percentage' && <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm">%</span>}
            </span>
          </Row>
          <Row label="Taxed as" msg={draft.kind === 'cash' ? 'Paid through payroll: tax, NI and student loan come off it.' : 'Not paid to you: income tax is due on its value.'}>
            <Segmented label="Taxed as" value={draft.kind} options={KINDS} onChange={set('kind')} />
          </Row>
        </Group>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-border pt-4">
        {editing && (
          <button type="button" disabled={saving} onClick={() => onDelete(editing)} className={cn(BUTTON, 'text-chart-5 hover:bg-muted')}>
            Delete
          </button>
        )}
        <button type="button" disabled={saving} onClick={onClose} className={cn(BUTTON, 'ml-auto text-muted-foreground')}>
          Cancel
        </button>
        <button type="button" onClick={() => void save()} disabled={saving} className={cn(BUTTON, 'bg-primary px-5 font-bold text-primary-foreground disabled:opacity-50')}>
          {saving ? 'Saving' : 'Save'}
        </button>
      </div>
    </>
  );
}

/** Add or change a bonus, allowance or benefit in kind. */
export function PackageSheet({ target, onOpenChange, onDelete }: {
  target: PackageTarget | null;
  onOpenChange: (open: boolean) => void;
  onDelete: (b: PackageBenefit) => void;
}) {
  // A new key per opening remounts the body; the last item stays on screen while the card shrinks.
  const [seen, setSeen] = useState<{ target: PackageTarget | null; last: PackageTarget | null; key: number }>({ target: null, last: null, key: 0 });
  if (target !== seen.target) setSeen({ target, last: target ?? seen.last, key: seen.key + (target === null ? 0 : 1) });
  const shown = target ?? seen.last;

  return (
    <Sheet open={target !== null} onOpenChange={onOpenChange}>
      <PillCardContent className="sm:max-w-lg">
        {shown !== null && <PackageBody key={seen.key} target={shown} onClose={() => onOpenChange(false)} onDelete={onDelete} />}
      </PillCardContent>
    </Sheet>
  );
}
