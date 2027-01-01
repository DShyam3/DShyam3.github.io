import { useMemo } from 'react';
import { Cpu } from 'lucide-react';
import { PillSwitch } from '@/components/shared/PillSwitch';
import { useChoice, useShown } from '@/hooks/useChoice';
import { cn } from '@/lib/utils';
import {
  formatBillions,
  licenceKind,
  modelKey,
  modelSize,
  type AiModelRow,
  type ArenaScoreRow,
  type LicenceKind,
} from './ai-catalogue';
import {
  fitModel,
  largestAtFullSpeedB,
  memoryNeededGb,
  parseMachine,
  QUANTS,
  type Fit,
  type InventoryDevice,
  type Machine,
  type Verdict,
} from './local-fit';
import { Empty, LicenceChip, LoadFailed, LoadingRows, NewsSection, NoteFailed, ShowMore, type SectionFold } from './NewsParts';

const PAGE = 10;

const VERDICT_LABEL: Record<Verdict, string> = {
  great: 'Runs well',
  usable: 'Usable',
  slow: 'Too slow',
  fits: 'Fits',
  no: 'Won’t fit',
};

/** The label carries the meaning; the colour only echoes it. */
const VERDICT_TONE: Record<Verdict, string> = {
  great: 'text-positive',
  usable: 'text-foreground',
  slow: 'text-muted-foreground',
  fits: 'text-foreground',
  no: 'text-muted-foreground',
};

const VERDICT_BAR: Record<Verdict, string> = {
  great: 'hsl(var(--positive))',
  usable: 'hsl(var(--peach))',
  fits: 'hsl(var(--sky))',
  slow: 'hsl(var(--muted-foreground))',
  no: 'hsl(var(--border))',
};

const RUNNABLE = new Set<Verdict>(['great', 'usable', 'fits']);

interface Candidate {
  key: string;
  model: AiModelRow;
  kind: LicenceKind;
  totalB: number;
  activeB: number | null;
  score: number | null;
  fits: Fit[];
}

const tokens = (tps: number) => (tps < 10 ? tps.toFixed(1) : String(Math.round(tps)));
/** Decimals only where they matter. */
const gb = (n: number) => (n >= 100 ? Math.round(n).toLocaleString('en-GB') : String(n));

function fitDetail(fit: Fit): string {
  if (!fit.quant) return `Needs ${gb(fit.needGb)} GB at 4-bit`;
  const where = fit.placement === 'split' ? ' + RAM' : fit.placement === 'cpu' ? ' on CPU' : '';
  const speed = fit.tokensPerSecond !== null ? ` · ≈${tokens(fit.tokensPerSecond)} tok/s` : ' · speed unknown';
  return `${fit.quant.label}${where}${speed}`;
}

function MachineGaugeCard({
  machine,
  selected,
  selectable,
  runnableCount,
  onSelect,
}: {
  machine: Machine;
  selected: boolean;
  selectable: boolean;
  runnableCount: number;
  onSelect: () => void;
}) {
  const totalGb = Math.max(machine.fastGb + machine.slowGb, 1);
  const fastPct = Math.round((machine.fastGb / totalGb) * 100);
  const maxB = largestAtFullSpeedB(machine);

  const content = (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 break-words text-sm font-semibold leading-snug text-foreground">
            <Cpu className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{machine.name}</span>
          </p>
          <p className="mt-1 truncate text-xs text-muted-foreground">{machine.summary}</p>
        </div>
        <span className="inline-flex min-h-5 shrink-0 items-center rounded-full bg-muted/60 px-2 font-mono text-xs font-medium tabular-nums text-foreground">
          ≈{maxB}B max
        </span>
      </div>

      <div className="space-y-1">
        <div
          aria-hidden="true"
          className="flex h-2 w-full overflow-hidden rounded-full bg-muted/50"
        >
          <div
            className="h-full rounded-l-full"
            style={{ width: `${fastPct}%`, backgroundColor: 'hsl(var(--positive))' }}
          />
          {machine.slowGb > 0 && (
            <div
              className="h-full rounded-r-full"
              style={{ width: `${100 - fastPct}%`, backgroundColor: 'hsl(var(--peach))' }}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs tabular-nums text-muted-foreground">
          <span>
            {machine.fastGb} GB fast{machine.slowGb > 0 ? ` + ${machine.slowGb} GB RAM` : ''}
          </span>
          <span className="text-foreground">{runnableCount} models fit</span>
        </div>
      </div>
    </div>
  );

  if (selectable) {
    return (
      <li>
        <button
          type="button"
          onClick={onSelect}
          aria-pressed={selected}
          className={cn(
            'block w-full rounded-xl border p-4 text-left transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            selected
              ? 'border-primary bg-card shadow-sm'
              : 'border-border/60 bg-muted/20 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/40',
          )}
        >
          {content}
        </button>
      </li>
    );
  }

  return (
    <li className="rounded-xl bg-well p-4">
      {content}
    </li>
  );
}

type Scope = 'mine' | 'all';
const SCOPES = [
  { key: 'mine', label: 'Runs on mine' },
  { key: 'all', label: 'All open' },
] as const;

type DisplayMode = 'visual' | 'table';
const DISPLAY_MODES = [
  { key: 'visual', label: 'Visual' },
  { key: 'table', label: 'Table' },
] as const;

export function RunItYourself({ models, arenaByKey, devices, loading, failed, fold }: {
  models: readonly AiModelRow[];
  arenaByKey: Map<string, ArenaScoreRow>;
  devices: readonly InventoryDevice[];
  loading: boolean;
  failed: { models: boolean; devices: boolean };
  fold: SectionFold;
}) {
  const [scope, setScope] = useChoice<Scope>('models', ['all'], 'mine');
  const [display, setDisplay] = useChoice<DisplayMode>('sizes', ['table'], 'visual');
  const [shown, setShown] = useShown('fits', PAGE);

  const machines = useMemo(
    () => devices.map(parseMachine).filter((machine): machine is Machine => machine !== null),
    [devices],
  );

  const [machineId, setMachineId] = useChoice<string>('machine', machines.map((machine) => machine.id), '');
  const safeMachineIdx = Math.max(0, machines.findIndex((machine) => machine.id === machineId));
  const activeMachine = machines[safeMachineIdx] ?? null;

  const candidates = useMemo(() => {
    const seen = new Set<string>();
    const list: Candidate[] = [];
    for (const model of models) {
      if (!model.is_open_weight) continue;
      const { totalB, activeB } = modelSize(model);
      if (totalB === null) continue;
      const key = model.hugging_face_id?.toLowerCase() ?? modelKey(model.name);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        model,
        kind: licenceKind(true, model.license),
        totalB,
        activeB,
        score: arenaByKey.get(modelKey(model.name))?.rating ?? null,
        fits: machines.map((machine) => fitModel(machine, totalB, activeB)),
      });
    }
    // Ranked models first, best first; the rest newest first (models arrive newest first).
    return list.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  }, [models, arenaByKey, machines]);

  const runnableCounts = useMemo(
    () => machines.map((_, i) => candidates.filter((c) => RUNNABLE.has(c.fits[i].verdict)).length),
    [candidates, machines],
  );

  const effectiveScope: Scope = machines.length ? scope : 'all';
  const visible = useMemo(() => {
    if (effectiveScope !== 'mine') return candidates;
    if (display === 'visual' && activeMachine) {
      return candidates.filter((c) => RUNNABLE.has(c.fits[safeMachineIdx].verdict));
    }
    return candidates.filter((c) => c.fits.some((fit) => RUNNABLE.has(fit.verdict)));
  }, [candidates, effectiveScope, display, activeMachine, safeMachineIdx]);

  const maxSpeed = useMemo(() => {
    if (!activeMachine) return 1;
    let best = 1;
    for (const c of visible.slice(0, shown)) {
      const tps = c.fits[safeMachineIdx]?.tokensPerSecond ?? 0;
      if (tps > best) best = tps;
    }
    return best;
  }, [activeMachine, visible, shown, safeMachineIdx]);

  return (
    <NewsSection
      id="news-run-it-yourself"
      title="RUN IT YOURSELF"
      fold={fold}
      note={loading ? undefined
        : failed.devices ? <NoteFailed what="Inventory" />
        : failed.models ? <NoteFailed what="the models" />
        : machines.length ? machines.map((machine) => machine.name).join(', ')
        : 'No computer yet'}
      info={
        <div className="space-y-2">
          <p>
            Open models matched against the computers in your Inventory (any item with a RAM line in its specs).
          </p>
          <p>
            Memory needed is weights at 4-bit (≈4.85 bits/weight) or 8-bit (≈8.5) plus 10% and 1 GB for an 8k context.
            Speed is estimated from memory bandwidth over active weights per token, and is unknown where a model
            does not publish how many weights are active.
          </p>
        </div>
      }
      actions={
        machines.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <PillSwitch
              label="Display mode"
              options={DISPLAY_MODES}
              value={display}
              onChange={setDisplay}
            />
            <PillSwitch
              label="Which models"
              options={SCOPES}
              value={scope}
              onChange={(value) => { setScope(value); setShown(PAGE); }}
            />
          </div>
        )
      }
    >
      {loading ? <LoadingRows rows={5} /> : (
        <>
          {machines.length > 0 ? (
            <ul className={cn('grid grid-cols-1 gap-4 lg:gap-6', machines.length === 2 && 'sm:grid-cols-2', machines.length > 2 && 'sm:grid-cols-2 xl:grid-cols-3')}>
              {machines.map((machine, idx) => (
                <MachineGaugeCard
                  key={machine.id}
                  machine={machine}
                  selected={idx === safeMachineIdx}
                  selectable={machines.length > 1 && display === 'visual'}
                  runnableCount={runnableCounts[idx] ?? 0}
                  onSelect={() => { setMachineId(machine.id); setShown(PAGE); }}
                />
              ))}
            </ul>
          ) : failed.devices ? (
            <LoadFailed what="Inventory, so there is nothing to size against" />
          ) : (
            <Empty>No computer in Inventory has a RAM line in its specs yet, so there is nothing to size against.</Empty>
          )}

          {failed.models ? <LoadFailed what="the models" /> : visible.length === 0 ? (
            <Empty>No matching open models with a known size yet.</Empty>
          ) : display === 'visual' && activeMachine ? (
            <>
              <ul className="space-y-4" aria-label={`Open models on ${activeMachine.name}`}>
                {visible.slice(0, shown).map((c) => {
                  const fit = c.fits[safeMachineIdx];
                  const speedPct = fit.tokensPerSecond !== null
                    ? Math.max(8, Math.min(100, (fit.tokensPerSecond / maxSpeed) * 100))
                    : 0;
                  const totalCapGb = Math.max(activeMachine.fastGb + activeMachine.slowGb, 1);
                  const memPct = Math.max(4, Math.min(100, (fit.needGb / totalCapGb) * 100));
                  const spills = fit.needGb > activeMachine.fastGb;
                  const placementLabel = !fit.quant
                    ? `Needs ${gb(fit.needGb)} GB`
                    : `${fit.quant.label}${fit.placement === 'split' ? ' · VRAM + RAM' : fit.placement === 'cpu' ? ' · CPU' : ' · GPU'}`;

                  return (
                    <li
                      key={c.key}
                      className="rounded-xl bg-well p-3 sm:p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 grow basis-48 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="break-words text-sm font-semibold leading-snug text-foreground">
                              {c.model.name}
                            </span>
                            <span className="inline-flex min-h-5 items-center rounded-full bg-muted/60 px-2 font-mono text-xs tabular-nums">
                              {formatBillions(c.totalB)}
                              {c.activeB !== null && c.activeB < c.totalB && ` · ${formatBillions(c.activeB)} active`}
                            </span>
                            {c.score !== null && (
                              <span className="inline-flex min-h-5 items-center rounded-full bg-primary/10 px-2 font-mono text-xs font-medium tabular-nums text-primary">
                                Arena {Math.round(c.score)}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span>{c.model.author}</span>
                            <LicenceChip kind={c.kind} licence={c.model.license} />
                          </div>
                        </div>

                        <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                          <span className={cn('block font-semibold', VERDICT_TONE[fit.verdict])}>
                            {VERDICT_LABEL[fit.verdict]}
                          </span>
                          <span className="text-muted-foreground">{placementLabel}</span>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1">
                          <div className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
                            <span>Memory footprint</span>
                            <span className="text-foreground">
                              {gb(fit.needGb)} / {spills ? `${totalCapGb} GB total` : `${activeMachine.fastGb} GB fast`}
                            </span>
                          </div>
                          <div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-full bg-muted/50">
                            <div
                              className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                              style={{
                                width: `${memPct}%`,
                                backgroundColor: spills ? 'hsl(var(--chart-4))' : 'hsl(var(--sky))',
                              }}
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between font-mono text-xs tabular-nums text-muted-foreground">
                            <span>Estimated speed</span>
                            <span className="text-foreground">
                              {fit.tokensPerSecond !== null ? `≈${tokens(fit.tokensPerSecond)} tok/s` : 'Unknown'}
                            </span>
                          </div>
                          <div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-full bg-muted/50">
                            <div
                              className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                              style={{
                                width: `${speedPct}%`,
                                backgroundColor: VERDICT_BAR[fit.verdict],
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <ShowMore shown={shown} total={visible.length} noun="models" onMore={() => setShown(shown + PAGE)} />
            </>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" role="region" aria-label="Open models table" tabIndex={0}>
                <table className="w-full min-w-[44rem] text-sm">
                  <caption className="sr-only">Open models with their size, memory needed, and how each of your machines would run them</caption>
                  <thead>
                    <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pr-3 font-medium">Model</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Size</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Memory 4-bit / 8-bit</th>
                      {machines.map((machine) => (
                        <th key={machine.id} scope="col" className="py-2 pr-3 font-medium last:pr-0">{machine.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/40">
                    {visible.slice(0, shown).map((c) => (
                      <tr key={c.key} className="align-top">
                        <td className="py-2 pr-3">
                          <span className="block break-words font-medium leading-snug">{c.model.name}</span>
                          <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            {c.model.author}
                            <LicenceChip kind={c.kind} licence={c.model.license} />
                            {c.score !== null && <span className="font-mono tabular-nums">Arena {Math.round(c.score)}</span>}
                          </span>
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3 text-right font-mono tabular-nums">
                          {formatBillions(c.totalB)}
                          {c.activeB !== null && c.activeB < c.totalB && <span className="block text-xs text-muted-foreground">{formatBillions(c.activeB)} active</span>}
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3 text-right font-mono tabular-nums">
                          {gb(memoryNeededGb(c.totalB, QUANTS[2].bits))} / {gb(memoryNeededGb(c.totalB, QUANTS[1].bits))} GB
                        </td>
                        {c.fits.map((fit, i) => (
                          <td key={machines[i].id} className="py-2 pr-3 last:pr-0">
                            <span className={cn('block font-medium', VERDICT_TONE[fit.verdict])}>{VERDICT_LABEL[fit.verdict]}</span>
                            <span className="block text-xs text-muted-foreground">{fitDetail(fit)}</span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ShowMore shown={shown} total={visible.length} noun="models" onMore={() => setShown(shown + PAGE)} />
            </>
          )}
        </>
      )}
    </NewsSection>
  );
}
