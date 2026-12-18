import { toISODate } from '@/lib/finance/dates';
import React, { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useToast } from '@/hooks/use-toast';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { useFinanceData } from '../FinanceDataContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CreditScoreEntry } from '@/features/finance/finance-types';
import { BUREAU_BANDS, BureauBand, CreditTier, describeArc, polarToCartesian } from '@/lib/finance';
import { cn } from '@/lib/utils';
import { Paperclip, Plus, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react';
import { signedDocumentUrl, uploadFinanceDocument } from '../finance-storage';

const CREDIT_TIER_COLORS: Record<CreditTier, string> = {
  1: 'hsl(var(--destructive))',
  2: 'hsl(var(--chart-4))',
  3: 'hsl(var(--chart-3))',
  4: 'hsl(var(--positive))',
  5: 'hsl(var(--chart-2))',
};

const CREDIT_TIER_CLASSES: Record<CreditTier, string> = {
  1: 'text-destructive',
  2: 'text-[hsl(var(--chart-4))]',
  3: 'text-[hsl(var(--chart-3))]',
  4: 'text-positive',
  5: 'text-[hsl(var(--chart-2))]',
};

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

interface CreditChartPoint {
  date: string;
  shortLabel: string;
  score: number;
  delta: number | null;
  ratingText: string;
  color: string;
  maxScore: number;
}

function formatScoreDateShort(iso: string): string {
  const parts = iso.split('-');
  if (parts.length < 2) return iso;
  const monthIdx = Number(parts[1]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return iso;
  return `${SHORT_MONTHS[monthIdx]} ${parts[0].slice(-2)}`;
}

function CreditScoreTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: CreditChartPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs font-mono text-popover-foreground shadow-md">
      <p className="text-muted-foreground">{point.date}</p>
      <p className="mt-1 tabular-nums font-bold" style={{ color: point.color }}>
        {point.score} <span className="font-normal text-muted-foreground">/ {point.maxScore}</span>
      </p>
      <div className="mt-1 flex items-center gap-2 text-xs">
        <span className="text-muted-foreground">{point.ratingText}</span>
        {point.delta !== null && point.delta !== 0 && (
          <span className={cn('tabular-nums font-semibold', point.delta > 0 ? 'text-positive' : 'text-destructive')}>
            {point.delta > 0 ? '+' : ''}{point.delta} pts
          </span>
        )}
      </div>
    </div>
  );
}

export default function CreditReportsSection() {
  const { toast } = useToast();
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const {
    removeUnusedDocument,
    fetchSupabaseData,
    currentLoadGenerations,
    creditBureaus,
    creditScores,
    deleteFinanceRows,
    profileId,
    saveDataToSupabase,
    setCreditScores,
  } = useFinanceData();

  const [isAddCreditScoreOpen, setIsAddCreditScoreOpen] = useState(false);
  const [hoveredBands, setHoveredBands] = useState<Record<'experian' | 'transunion' | 'equifax', BureauBand | null>>({
    experian: null,
    transunion: null,
    equifax: null,
  });

  interface BureauScoreDraft {
    included: boolean;
    score: number | '';
    originalScore: number | null;
  }

  const [logDate, setLogDate] = useState(() => toISODate(new Date()));
  const [reportFile, setReportFile] = useState<File | null>(null);
  const stagedReport = React.useRef<{ file: File; profileId: string; path: string } | null>(null);
  const [isSavingScores, setIsSavingScores] = useState(false);
  const [bureauDrafts, setBureauDrafts] = useState<Record<'experian' | 'transunion' | 'equifax', BureauScoreDraft>>({
    experian: { included: true, score: '', originalScore: null },
    transunion: { included: true, score: '', originalScore: null },
    equifax: { included: true, score: '', originalScore: null },
  });

  const openLogDialog = React.useCallback(() => {
    const drafts: Record<'experian' | 'transunion' | 'equifax', BureauScoreDraft> = {
      experian: { included: true, score: '', originalScore: null },
      transunion: { included: true, score: '', originalScore: null },
      equifax: { included: true, score: '', originalScore: null },
    };

    creditBureaus.forEach(bureau => {
      const key = bureau.key as 'experian' | 'transunion' | 'equifax';
      const entries = creditScores[key] || [];
      const latest = entries.length > 0 ? entries[entries.length - 1] : null;
      drafts[key] = {
        included: true,
        score: latest ? latest.score : '',
        originalScore: latest ? latest.score : null,
      };
    });

    setBureauDrafts(drafts);
    setLogDate(toISODate(new Date()));
    stagedReport.current = null;
    setReportFile(null);
    setIsAddCreditScoreOpen(true);
  }, [creditBureaus, creditScores]);

  const setAllInclusion = (included: boolean) => {
    setBureauDrafts(prev => {
      const next = { ...prev };
      (Object.keys(next) as Array<'experian' | 'transunion' | 'equifax'>).forEach(k => {
        next[k] = { ...next[k], included };
      });
      return next;
    });
  };

  const handleAddCreditScores = async (e: React.FormEvent) => {
    e.preventDefault();
    const bureausToUpdate = creditBureaus.filter(b => bureauDrafts[b.key as 'experian' | 'transunion' | 'equifax']?.included);

    if (bureausToUpdate.length === 0) {
      toast({
        title: 'No bureaus selected',
        description: 'Please select at least one credit bureau to log.',
        variant: 'destructive',
      });
      return;
    }

    // Validate scores for all included bureaus
    for (const bureau of bureausToUpdate) {
      const key = bureau.key as 'experian' | 'transunion' | 'equifax';
      const draft = bureauDrafts[key];
      if (draft.score === '' || typeof draft.score !== 'number' || draft.score < 0 || draft.score > bureau.maxScore) {
        toast({
          title: 'Invalid Score',
          description: `Please enter a valid score between 0 and ${bureau.maxScore} for ${bureau.label}.`,
          variant: 'destructive',
        });
        return;
      }
    }

    if (isSavingScores) return;
    const builtAt = currentLoadGenerations();
    let storagePath: string | undefined;
    if (reportFile) {
      if (!profileId) {
        toast({
          title: 'No profile loaded',
          description: 'The report could not be archived because no finance profile is active.',
          variant: 'destructive',
        });
        return;
      }
      setIsSavingScores(true);
      try {
        const staged = stagedReport.current;
        storagePath = staged?.file === reportFile && staged.profileId === profileId
          ? staged.path
          : (await uploadFinanceDocument(reportFile, profileId)).path;
        stagedReport.current = { file: reportFile, profileId, path: storagePath };
      } catch (error) {
        toast({
          title: 'Could not archive report',
          description: error instanceof Error ? error.message : 'Please choose a PDF, PNG or JPEG and try again.',
          variant: 'destructive',
        });
        setIsSavingScores(false);
        return;
      }
    }

    const updated = { ...creditScores };
    const summaries: string[] = [];
    const replacedPaths = new Set<string>();

    for (const bureau of bureausToUpdate) {
      const key = bureau.key as 'experian' | 'transunion' | 'equifax';
      const draft = bureauDrafts[key];
      const scoreNum = Number(draft.score);
      const existingEntries = updated[key] || [];

      // Check if an entry already exists for logDate
      const existingIdx = existingEntries.findIndex(e => e.date === logDate);
      if (existingIdx >= 0) {
        const copy = [...existingEntries];
        const previousPath = copy[existingIdx].storagePath;
        if (storagePath && previousPath && previousPath !== storagePath) {
          replacedPaths.add(previousPath);
        }
        copy[existingIdx] = {
          ...copy[existingIdx],
          score: scoreNum,
          storagePath: storagePath ?? copy[existingIdx].storagePath,
        };
        updated[key] = copy;
      } else {
        const newEntry: CreditScoreEntry = {
          id: 'cs_' + Date.now() + '_' + key,
          date: logDate,
          score: scoreNum,
          storagePath,
        };
        updated[key] = [...existingEntries, newEntry].sort((a, b) => a.date.localeCompare(b.date));
      }

      if (draft.originalScore !== null) {
        const delta = scoreNum - draft.originalScore;
        if (delta === 0) {
          summaries.push(`${bureau.label}: ${scoreNum} (unchanged)`);
        } else {
          summaries.push(`${bureau.label}: ${scoreNum} (${delta > 0 ? `+${delta}` : delta} pts)`);
        }
      } else {
        summaries.push(`${bureau.label}: ${scoreNum}`);
      }
    }

    setIsSavingScores(true);
    const saved = await saveDataToSupabase('accounts', { creditScores: updated }, builtAt);
    if (!saved || currentLoadGenerations().finance_credit_scores !== builtAt.finance_credit_scores) {
      await fetchSupabaseData({ skipStaticReference: true });
    } else {
      setCreditScores(current => current === creditScores ? updated : current);
    }
    if (!saved) {
      setIsSavingScores(false);
      toast({ title: 'Could not confirm scores', description: 'Check the refreshed scores and retry. No reports were removed.', variant: 'destructive' });
      return;
    }
    stagedReport.current = null;
    for (const path of replacedPaths) await removeUnusedDocument(path);
    setIsSavingScores(false);
    setIsAddCreditScoreOpen(false);
    toast({
      title: storagePath ? `Credit Scores and Report Logged (${bureausToUpdate.length})` : `Credit Scores Logged (${bureausToUpdate.length})`,
      description: summaries.join(' · '),
    });
  };

  const openScoreReport = async (path: string) => {
    const url = await signedDocumentUrl(path);
    if (!url) {
      toast({
        title: 'Could not open report',
        description: 'The private document could not be opened. Please try again.',
        variant: 'destructive',
      });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const performDeleteCreditScore = async (bureau: 'experian' | 'transunion' | 'equifax', entryId: string) => {
    const removed = creditScores[bureau].find(entry => entry.id === entryId);
    const updated = {
      ...creditScores,
      [bureau]: creditScores[bureau].filter(e => e.id !== entryId),
    };
    if (!removed) return;
    if (isSavingScores) {
      toast({ title: 'Not deleted', description: 'The last change to your scores is still being saved. Try again in a moment.', variant: 'destructive' });
      return;
    }
    setIsSavingScores(true);
    if (!(await deleteFinanceRows('finance_credit_scores', [entryId]))) {
      await fetchSupabaseData({ skipStaticReference: true });
      setIsSavingScores(false);
      return;
    }
    setCreditScores(current => current === creditScores ? updated : current);
    if (removed.storagePath) await removeUnusedDocument(removed.storagePath);
    setIsSavingScores(false);
    toast({ title: 'Score Entry Deleted', description: 'Credit score entry removed.' });
  };

  const handleDeleteCreditScore = (
    bureau: 'experian' | 'transunion' | 'equifax',
    entryId: string,
  ) =>
    askDelete({
      title: 'Delete score entry',
      description: 'Delete this credit score entry? This action cannot be undone.',
      // Not awaited: after a timeout the reload waits 30 s, and the dialog would stay locked.
      onConfirm: () => { void performDeleteCreditScore(bureau, entryId); },
    });

  const getRatingFromBands = (score: number, bureauKey: 'experian' | 'transunion' | 'equifax') => {
    const bands = BUREAU_BANDS[bureauKey];
    const found = bands.find(b => score >= b.min && score <= b.max);
    if (found) {
      return {
        text: found.name,
        cls: CREDIT_TIER_CLASSES[found.tier],
        color: CREDIT_TIER_COLORS[found.tier],
        band: found,
      };
    }
    return { text: 'Unknown', cls: 'text-muted-foreground', color: 'hsl(var(--muted-foreground))', band: null };
  };

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border/50 pb-4">
          <div className="min-w-0">
            <h3 className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-primary shrink-0" /> Credit Reports
            </h3>
          </div>
          <Button onClick={openLogDialog} className="rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs h-8 px-3 shrink-0 self-start sm:self-auto font-mono">
            <Plus className="h-3.5 w-3.5" /> Log Scores
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {creditBureaus.map(bureau => {
            const entries = creditScores[bureau.key] || [];
            const latest = entries.length > 0 ? entries[entries.length - 1] : null;
            const prev = entries.length > 1 ? entries[entries.length - 2] : null;
            const delta = latest && prev ? latest.score - prev.score : 0;

            const rating = latest ? getRatingFromBands(latest.score, bureau.key) : null;
            const bands = BUREAU_BANDS[bureau.key];
            const scoreAngle = latest ? 140 + (Math.min(latest.score, bureau.maxScore) / bureau.maxScore) * 260 : 140;
            const dotPos = polarToCartesian(80, 75, 54, scoreAngle);

            return (
              <Card key={bureau.key} className="rounded-lg border border-border/40 bg-card/50 hover:border-border/80 transition-colors p-5 flex flex-col justify-between space-y-4 shadow-none">
                {/* Bureau Card Header */}
                <div className="flex items-center justify-between border-b border-border/30 pb-3">
                  <div className="space-y-1">
                    <span className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground">
                      {bureau.label}
                    </span>
                    <p className="text-xs font-mono text-muted-foreground">
                      Scale 0–{bureau.maxScore}
                    </p>
                  </div>
                  {rating && (
                    <span
                      className="inline-flex min-h-5 items-center px-2 rounded-sm text-xs font-mono font-semibold border"
                      style={{
                        color: rating.color,
                        borderColor: `${rating.color}40`,
                        backgroundColor: `${rating.color}15`,
                      }}
                    >
                      {rating.text}
                    </span>
                  )}
                </div>

                {/* Minimal SVG Arch Gauge */}
                <div className="flex flex-col items-center justify-center py-1">
                  <svg className="w-48 h-32 overflow-visible mx-auto" viewBox="0 15 160 105">
                    {/* Background Track Arc */}
                    <path
                      d={describeArc(80, 75, 54, 140, 400)}
                      fill="none"
                      stroke="currentColor"
                      className="text-muted/20"
                      strokeWidth="7"
                      strokeLinecap="round"
                    />

                    {/* Progress Arc */}
                    {latest && latest.score > 0 && (
                      <path
                        d={describeArc(80, 75, 54, 140, scoreAngle)}
                        fill="none"
                        stroke={rating ? rating.color : bureau.color}
                        strokeWidth="7"
                        strokeLinecap="round"
                      />
                    )}

                    {/* Indicator Dot */}
                    {latest && latest.score > 0 && (
                      <circle
                        cx={dotPos.x}
                        cy={dotPos.y}
                        r="4.5"
                        fill={rating ? rating.color : bureau.color}
                        stroke="hsl(var(--card))"
                        strokeWidth="2"
                      />
                    )}

                    {/* Centered Score Figure inside SVG */}
                    <text
                      x="80"
                      y="68"
                      textAnchor="middle"
                      className="font-mono text-3xl font-bold tracking-tight"
                      style={{ fill: rating ? rating.color : bureau.color }}
                    >
                      {latest ? latest.score : '—'}
                    </text>
                    <text
                      x="80"
                      y="84"
                      textAnchor="middle"
                      className="font-mono text-xs fill-muted-foreground"
                    >
                      of {bureau.maxScore}
                    </text>
                    {delta !== 0 && (
                      <text
                        x="80"
                        y="98"
                        textAnchor="middle"
                        className={cn(
                          "font-mono text-xs font-semibold",
                          delta > 0 ? "fill-positive" : delta < 0 ? "fill-destructive" : "fill-muted-foreground"
                        )}
                      >
                        {delta > 0 ? '+' : ''}{delta} pts
                      </text>
                    )}
                  </svg>
                </div>

                {/* Tier Range Segment Bar */}
                <div className="space-y-2 w-full pt-1">
                  <div className="flex items-center gap-1 w-full h-1.5 rounded-full overflow-hidden bg-muted/20">
                    {bands.map(b => {
                      const isCurrent = latest && latest.score >= b.min && latest.score <= b.max;
                      const isHovered = hoveredBands[bureau.key]?.name === b.name;
                      const widthPct = ((b.max - b.min) / bureau.maxScore) * 100;
                      return (
                        <div
                          key={b.name}
                          style={{
                            width: `${widthPct}%`,
                            backgroundColor: CREDIT_TIER_COLORS[b.tier],
                          }}
                          className={cn(
                            "h-full transition-all cursor-pointer rounded-sm",
                            isCurrent || isHovered
                              ? "opacity-100 ring-1 ring-foreground/40 shadow-sm"
                              : "opacity-35 hover:opacity-75"
                          )}
                          title={`${b.name}: ${b.min}–${b.max}`}
                          onMouseEnter={() => setHoveredBands(prev => ({ ...prev, [bureau.key]: b }))}
                          onMouseLeave={() => setHoveredBands(prev => ({ ...prev, [bureau.key]: null }))}
                        />
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-xs font-mono min-h-[18px]">
                    <span
                      className="font-medium"
                      style={{
                        color: hoveredBands[bureau.key]
                          ? CREDIT_TIER_COLORS[hoveredBands[bureau.key]!.tier]
                          : rating
                            ? rating.color
                            : undefined,
                      }}
                    >
                      {hoveredBands[bureau.key]?.name ?? (rating?.text || 'Unrated')}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {hoveredBands[bureau.key]
                        ? `${hoveredBands[bureau.key]?.min}–${hoveredBands[bureau.key]?.max}`
                        : rating?.band
                          ? `${rating.band.min}–${rating.band.max}`
                          : `0–${bureau.maxScore}`}
                    </span>
                  </div>
                </div>

                {/* Score History Section */}
                <div className="border-t border-border/30 pt-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono font-semibold text-muted-foreground">
                    <span className="uppercase tracking-wider">Score History</span>
                    {latest && (
                      <span className="font-normal text-muted-foreground">
                        Last: {latest.date}
                      </span>
                    )}
                  </div>

                  {entries.length >= 2 && (() => {
                    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
                    const chartData: CreditChartPoint[] = sorted.map((entry, idx) => {
                      const r = getRatingFromBands(entry.score, bureau.key);
                      return {
                        date: entry.date,
                        shortLabel: formatScoreDateShort(entry.date),
                        score: entry.score,
                        delta: idx > 0 ? entry.score - sorted[idx - 1].score : null,
                        ratingText: r.text,
                        color: r.color,
                        maxScore: bureau.maxScore,
                      };
                    });
                    const scores = chartData.map(d => d.score);
                    const minScore = Math.min(...scores);
                    const maxVal = Math.max(...scores);
                    const pad = Math.max(25, Math.round((maxVal - minScore) * 0.25));
                    const yMin = Math.max(0, Math.floor((minScore - pad) / 10) * 10);
                    const yMax = Math.min(bureau.maxScore, Math.ceil((maxVal + pad) / 10) * 10);
                    const strokeColor = rating ? rating.color : bureau.color;
                    const gradId = `credit-score-grad-${bureau.key}`;

                    return (
                      <div className="h-28 w-full pt-1" aria-label={`${bureau.label} score progression`}>
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={chartData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                            <defs>
                              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={strokeColor} stopOpacity={0.28} />
                                <stop offset="100%" stopColor={strokeColor} stopOpacity={0.02} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.4} />
                            <XAxis
                              dataKey="shortLabel"
                              tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                              tickLine={false}
                              axisLine={false}
                              minTickGap={20}
                            />
                            <YAxis
                              domain={[yMin, yMax]}
                              tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }}
                              tickLine={false}
                              axisLine={false}
                              width={48}
                            />
                            <Tooltip content={<CreditScoreTooltip />} />
                            <Area
                              type="monotone"
                              dataKey="score"
                              stroke={strokeColor}
                              strokeWidth={2}
                              fill={`url(#${gradId})`}
                              dot={{ r: 3, fill: strokeColor, stroke: 'hsl(var(--card))', strokeWidth: 1.5 }}
                              activeDot={{ r: 4.5, fill: strokeColor, stroke: 'hsl(var(--card))', strokeWidth: 2 }}
                              isAnimationActive={false}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    );
                  })()}

                  {entries.length > 0 ? (
                    <div className="space-y-1">
                      {[...entries].reverse().map(entry => {
                        const entryRating = getRatingFromBands(entry.score, bureau.key);
                        return (
                          <div
                            key={entry.id}
                            className="group flex items-center justify-between py-1 px-2 rounded-sm hover:bg-muted/20 transition-colors text-xs font-mono"
                          >
                            <span className="text-muted-foreground text-xs">{entry.date}</span>
                            <div className="flex items-center gap-2">
                              <span
                                className="font-bold tabular-nums text-xs"
                                style={{ color: entryRating.color }}
                              >
                                {entry.score}
                              </span>
                              {entry.storagePath && (
                                <button
                                  type="button"
                                  onClick={() => void openScoreReport(entry.storagePath!)}
                                  className="text-muted-foreground hover:text-foreground p-1"
                                  title="Open attached report"
                                >
                                  <Paperclip className="h-3 w-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteCreditScore(bureau.key, entry.id)}
                                className="text-muted-foreground hover:text-destructive p-1 card-actions"
                                title="Delete entry"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="text-xs text-muted-foreground italic py-3 text-center font-mono">
                      No score history logged.
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Log Credit Scores Dialog */}
      <Dialog open={isAddCreditScoreOpen} onOpenChange={setIsAddCreditScoreOpen}>
        <DialogContent className="sm:rounded-lg border border-border/40 bg-card sm:max-w-lg font-mono shadow-none p-5 sm:p-6 gap-3">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-xs uppercase tracking-wider font-mono font-semibold text-foreground flex items-center gap-2">
              <span>Log Credit Scores</span>
              <span className="text-xs font-normal text-muted-foreground px-2 inline-flex min-h-5 items-center rounded-sm bg-muted/40 border border-border/30">
                All 3 Bureaus
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground font-mono">
              Scores are pre-filled. Update any that changed.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddCreditScores} className="space-y-4 pt-1">
            {/* Date Checked & Selection Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border/30">
              <div className="flex items-center gap-2">
                <Label htmlFor="cs-date" className="text-xs font-mono text-muted-foreground shrink-0">
                  Date Checked:
                </Label>
                <Input
                  id="cs-date"
                  type="date"
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  className="rounded-lg h-8 border border-border/40 bg-background/50 text-xs font-mono w-36 sm:w-40"
                  required
                />
              </div>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                <span className="text-xs text-muted-foreground mr-1">Include:</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAllInclusion(true)}
                  className="h-6 px-2 text-xs rounded-md border-border/40 font-mono"
                >
                  All (3)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAllInclusion(false)}
                  className="h-6 px-2 text-xs rounded-md border-border/40 font-mono"
                >
                  None
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="credit-report-file" className="text-xs font-mono text-muted-foreground">
                Report evidence <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="credit-report-file"
                type="file"
                accept="application/pdf,image/png,image/jpeg"
                onChange={(event) => setReportFile(event.target.files?.[0] ?? null)}
                className="h-8 cursor-pointer border-border/40 bg-background/50 text-xs font-mono file:mr-2 file:border-0 file:bg-transparent file:text-xs file:font-medium"
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                Stored privately. File type is checked before upload.
              </p>
            </div>

            {/* Bureau Cards */}
            <div className="space-y-3">
              {creditBureaus.map(bureau => {
                const key = bureau.key as 'experian' | 'transunion' | 'equifax';
                const draft = bureauDrafts[key] || { included: true, score: '', originalScore: null };
                const numScore = typeof draft.score === 'number' ? draft.score : null;
                const delta = numScore !== null && draft.originalScore !== null ? numScore - draft.originalScore : null;
                const rating = numScore !== null ? getRatingFromBands(numScore, key) : null;

                return (
                  <div
                    key={bureau.key}
                    className={cn(
                      "rounded-lg border transition-colors p-3 space-y-2 font-mono text-xs",
                      draft.included
                        ? "border-border/60 bg-muted/15"
                        : "border-border/20 bg-muted/5 text-muted-foreground"
                    )}
                  >
                    {/* Header: Checkbox + Bureau Name + Status Pill */}
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={draft.included}
                          onChange={(e) => {
                            setBureauDrafts(prev => ({
                              ...prev,
                              [key]: { ...prev[key], included: e.target.checked },
                            }));
                          }}
                          className="rounded border-border/60 text-primary accent-primary h-3.5 w-3.5 cursor-pointer"
                        />
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: bureau.color }} />
                        <span className="font-semibold text-foreground">{bureau.label}</span>
                        <span className="text-xs text-muted-foreground">0–{bureau.maxScore}</span>
                      </label>

                      {/* Live Status Pill */}
                      <div>
                        {!draft.included ? (
                          <span className="inline-block text-xs text-muted-foreground bg-muted/40 px-2 leading-5 rounded-md font-mono">
                            Excluded
                          </span>
                        ) : draft.score === '' ? (
                          <span className="inline-block text-xs text-muted-foreground bg-muted/40 px-2 leading-5 rounded-md font-mono">
                            Empty
                          </span>
                        ) : draft.originalScore !== null && delta === 0 ? (
                          <span className="inline-block text-xs text-muted-foreground bg-muted/50 border border-border/40 px-2 leading-5 rounded-md font-mono font-medium">
                            Unchanged
                          </span>
                        ) : draft.originalScore !== null && delta !== null && delta > 0 ? (
                          <span className="inline-block text-xs text-positive bg-positive/10 border border-positive/30 px-2 leading-5 rounded-md font-mono font-bold">
                            +{delta} pts ▴
                          </span>
                        ) : draft.originalScore !== null && delta !== null && delta < 0 ? (
                          <span className="inline-block text-xs text-destructive bg-destructive/10 border border-destructive/30 px-2 leading-5 rounded-md font-mono font-bold">
                            {delta} pts ▾
                          </span>
                        ) : (
                          <span className="inline-block text-xs text-primary bg-primary/10 border border-primary/30 px-2 leading-5 rounded-md font-mono">
                            First score
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Score Input + Tier Indicator */}
                    {draft.included && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center pt-1">
                        <div className="relative">
                          <Input
                            type="number"
                            min="0"
                            max={bureau.maxScore}
                            placeholder={draft.originalScore !== null ? String(draft.originalScore) : `0–${bureau.maxScore}`}
                            value={draft.score}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBureauDrafts(prev => ({
                                ...prev,
                                [key]: {
                                  ...prev[key],
                                  score: val === '' ? '' : parseInt(val, 10) || 0,
                                },
                              }));
                            }}
                            className="rounded-lg h-8 border border-border/40 bg-background/50 text-xs font-mono tabular-nums pr-14"
                            required={draft.included}
                          />
                          {draft.originalScore !== null && draft.score !== draft.originalScore && (
                            <button
                              type="button"
                              title="Revert to current score"
                              onClick={() => {
                                setBureauDrafts(prev => ({
                                  ...prev,
                                  [key]: { ...prev[key], score: draft.originalScore! },
                                }));
                              }}
                              className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          )}
                        </div>

                        <div className="flex items-center justify-between sm:justify-start gap-2">
                          {rating ? (
                            <span
                              className="inline-flex min-h-5 items-center px-2 rounded-md text-xs font-mono font-semibold border"
                              style={{
                                color: rating.color,
                                borderColor: `${rating.color}40`,
                                backgroundColor: `${rating.color}15`,
                              }}
                            >
                              {rating.text}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground italic">Enter score</span>
                          )}
                          {draft.originalScore !== null && (
                            <span className="text-xs text-muted-foreground">
                              (Current: {draft.originalScore})
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <DialogFooter className="pt-3">
              <Button
                variant="outline"
                type="button"
                onClick={() => setIsAddCreditScoreOpen(false)}
                className="rounded-lg h-9 px-4 text-xs font-mono border-border/40"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSavingScores || creditBureaus.filter(b => bureauDrafts[b.key as 'experian' | 'transunion' | 'equifax']?.included).length === 0}
                className="rounded-lg h-9 px-4 text-xs font-mono bg-primary text-primary-foreground"
              >
                {(() => {
                  const count = creditBureaus.filter(b => bureauDrafts[b.key as 'experian' | 'transunion' | 'equifax']?.included).length;
                  if (count === 0) return 'Select at least 1 bureau';
                  if (isSavingScores) return 'Archiving report…';
                  return `Log ${count} ${count === 1 ? 'Score' : 'Scores'}`;
                })()}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {deleteDialog}
    </>
  );
}
