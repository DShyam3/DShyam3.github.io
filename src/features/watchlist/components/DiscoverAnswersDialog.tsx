import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Film, History, RotateCcw, Tv } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { SegmentedControl } from '@/components/shared/SegmentedControl';
import { useTMDB } from '@/features/watchlist/useTMDB';
import type { RecentDiscoverAnswer } from '@/features/watchlist/useDiscovery';

type AnswerFilter = 'all' | RecentDiscoverAnswer['kind'];

const FILTER_OPTIONS: readonly { key: AnswerFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'not_seen', label: "Haven't seen" },
  { key: 'skip', label: 'Skipped' },
  { key: 'not_interested', label: 'Not interested' },
];

const KIND_LABELS: Record<RecentDiscoverAnswer['kind'], string> = {
  not_interested: 'Not interested',
  skip: 'Skipped',
  not_seen: "Haven't seen it",
};

const PAGE_SIZE = 20;

function formatAnsweredAt(iso: string | null): string {
  if (!iso) return 'Date unknown';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Date unknown';
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function AnswerRow({
  entry,
  onRevert,
}: {
  entry: RecentDiscoverAnswer;
  onRevert: (entry: RecentDiscoverAnswer) => Promise<void>;
}) {
  const { getMovieDetails } = useTMDB();
  const [reverting, setReverting] = useState(false);
  const [failed, setFailed] = useState(false);

  const { data: details } = useQuery({
    queryKey: ['watchlist', 'answer-title', entry.media, entry.id],
    staleTime: 30 * 60 * 1000,
    retry: false,
    queryFn: () => getMovieDetails(entry.id, entry.media, { retryRateLimit: false }),
  });

  const handleRevert = async () => {
    setReverting(true);
    setFailed(false);
    try {
      await onRevert(entry);
    } catch {
      setFailed(true);
      setReverting(false);
    }
  };

  const label = details?.title ?? `${entry.media === 'movie' ? 'Film' : 'Series'} #${entry.id}`;

  return (
    <li className="flex items-center gap-3 py-2">
      <div className="aspect-[2/3] w-10 shrink-0 overflow-hidden rounded bg-muted">
        {details?.poster ? (
          <img src={details.poster} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <div data-section="watchlist" className="missing-art flex h-full w-full items-center justify-center">
            {entry.media === 'movie' ? <Film className="h-4 w-4" aria-hidden="true" /> : <Tv className="h-4 w-4" aria-hidden="true" />}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="truncate font-serif text-sm font-medium text-foreground">
          {label}
          {details?.release_year ? (
            <span className="ml-1 font-sans text-xs font-normal text-muted-foreground">({details.release_year})</span>
          ) : null}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          <span>{KIND_LABELS[entry.kind]}</span>
          <span> · {formatAnsweredAt(entry.answeredAt)}</span>
        </p>
        {failed ? <p role="alert" className="text-xs text-destructive">Couldn’t revert. Try again.</p> : null}
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={reverting}
        onClick={() => void handleRevert()}
        className="min-h-9 shrink-0 gap-1 rounded-full px-3 text-xs"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{reverting ? 'Reverting…' : 'Revert'}</span>
      </Button>
    </li>
  );
}

/**
 * Dialog listing recent Discover answers (newest first) across Not interested,
 * Skipped, and Haven't seen it, with 1-tap Revert per title.
 */
export function DiscoverAnswersDialog({
  answers,
  onRevert,
}: {
  answers: readonly RecentDiscoverAnswer[];
  onRevert: (entry: RecentDiscoverAnswer) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<AnswerFilter>('all');
  const [shown, setShown] = useState(PAGE_SIZE);

  const filtered = filter === 'all' ? answers : answers.filter((a) => a.kind === filter);
  const visible = filtered.slice(0, shown);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setShown(PAGE_SIZE);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-9 gap-2 rounded-full px-3 text-xs text-muted-foreground hover:text-foreground">
          <History className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Recent answers ({answers.length})</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl max-h-[85dvh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="font-serif">Recent Discover answers</DialogTitle>
          <DialogDescription>
            Newest first. Revert any title you dismissed or marked “Haven’t seen it” by mistake.
          </DialogDescription>
        </DialogHeader>

        <div className="shrink-0">
          <SegmentedControl
            label="Filter Discover answers"
            options={FILTER_OPTIONS}
            value={filter}
            onChange={(next) => {
              setFilter(next);
              setShown(PAGE_SIZE);
            }}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {visible.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No answers in this category.</p>
          ) : (
            <ul className="divide-y divide-border/50">
              {visible.map((entry) => (
                <AnswerRow key={entry.key} entry={entry} onRevert={onRevert} />
              ))}
            </ul>
          )}
          {shown < filtered.length ? (
            <div className="flex justify-center pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9 rounded-full px-4 text-xs"
                onClick={() => setShown((count) => count + PAGE_SIZE)}
              >
                Show more ({filtered.length - shown} left)
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
