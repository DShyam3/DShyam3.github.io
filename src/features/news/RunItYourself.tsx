import { useMemo, useState } from 'react';
import { PillSwitch } from '@/features/finance/components/PillSwitch';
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
import { Empty, LicenceChip, LoadingRows, NewsSection, ShowMore } from './NewsParts';

const PAGE = 15;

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

const RUNNABLE = new Set<Verdict>(['great', 'usable', 'fits']);

interface Candidate {
  key: string;
  model: AiModelRow;
  kind: LicenceKind;
  totalB: number;
  activeB: number;
  score: number | null;
  fits: Fit[];
}

const tokens = (tps: number) => (tps < 10 ? tps.toFixed(1) : String(Math.round(tps)));
/** Decimals only where they matter. */
const gb = (n: number) => (n >= 100 ? Math.round(n).toLocaleString('en-GB') : String(n));

function fitDetail(fit: Fit): string {
  if (!fit.quant) return `Needs ${gb(fit.needGb)} GB at 4-bit`;
  const where = fit.placement === 'split' ? ' + RAM' : fit.placement === 'cpu' ? ' on CPU' : '';
  const speed = fit.tokensPerSecond !== null ? ` · ≈${tokens(fit.tokensPerSecond)} tok/s` : '';
  return `${fit.quant.label}${where}${speed}`;
}

function MachineCard({ machine }: { machine: Machine }) {
  return (
    <li className="min-w-0 space-y-2 border-l-2 border-border/70 pl-4">
      <div>
        <p className="break-words font-medium">{machine.name}</p>
        <p className="break-words text-sm text-muted-foreground">{machine.summary}</p>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">For models</dt>
        <dd className="font-mono tabular-nums">
          {machine.fastGb} GB at full speed{machine.slowGb > 0 && ` + ${machine.slowGb} GB slower`}
        </dd>
        <dt className="text-muted-foreground">Largest</dt>
        <dd className="font-mono tabular-nums">≈{largestAtFullSpeedB(machine)}B weights at 4-bit, full speed</dd>
      </dl>
    </li>
  );
}

type Scope = 'mine' | 'all';
const SCOPES = [
  { key: 'mine', label: 'Runs on mine' },
  { key: 'all', label: 'All open models' },
] as const;

export function RunItYourself({ models, arenaByKey, devices, loading }: {
  models: readonly AiModelRow[];
  arenaByKey: Map<string, ArenaScoreRow>;
  devices: readonly InventoryDevice[];
  loading: boolean;
}) {
  const [scope, setScope] = useState<Scope>('mine');
  const [shown, setShown] = useState(PAGE);

  const machines = useMemo(
    () => devices.map(parseMachine).filter((machine): machine is Machine => machine !== null),
    [devices],
  );

  const candidates = useMemo(() => {
    const seen = new Set<string>();
    const list: Candidate[] = [];
    for (const model of models) {
      if (!model.is_open_weight) continue;
      const { totalB, activeB } = modelSize(model.name, model.parameters_b);
      if (totalB === null || activeB === null) continue;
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

  const effectiveScope: Scope = machines.length ? scope : 'all';
  const visible = effectiveScope === 'mine'
    ? candidates.filter((c) => c.fits.some((fit) => RUNNABLE.has(fit.verdict)))
    : candidates;

  return (
    <NewsSection
      id="news-run-it-yourself"
      title="RUN IT YOURSELF"
      caption="Open models, how big they are, and how each computer in your inventory would run them."
      info={
        <div className="space-y-2">
          <p>
            Memory needed is the weights at that precision (4-bit ≈ 4.85 bits a weight, 8-bit ≈ 8.5) plus 10% and
            1 GB for an 8k context. A Mac’s GPU can use about two thirds of its memory, three quarters above 36 GB.
          </p>
          <p>
            Speed is 60% of the memory bandwidth divided by the bytes read per token, so a mixture-of-experts model
            only pays for its active weights. Spilling into system RAM is far slower. Estimates, not benchmarks.
          </p>
          <p>Machines come from Inventory items with a RAM line in their specs.</p>
        </div>
      }
      actions={
        machines.length > 0 && (
          <PillSwitch label="Which models" options={SCOPES} value={scope} onChange={(value) => { setScope(value); setShown(PAGE); }} />
        )
      }
    >
      {loading ? <LoadingRows rows={6} /> : (
        <>
          {machines.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {machines.map((machine) => <MachineCard key={machine.id} machine={machine} />)}
            </ul>
          ) : (
            <Empty>No computer in Inventory has a RAM line in its specs yet, so there is nothing to size against.</Empty>
          )}
          {visible.length === 0 ? <Empty>No open models with a known size yet.</Empty> : (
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
                          {c.activeB < c.totalB && <span className="block text-xs text-muted-foreground">{formatBillions(c.activeB)} active</span>}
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
              <ShowMore shown={shown} total={visible.length} noun="models" onMore={() => setShown((n) => n + PAGE)} />
            </>
          )}
        </>
      )}
    </NewsSection>
  );
}
