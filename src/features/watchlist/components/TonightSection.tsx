import { useMemo, useState } from 'react';
import { Clock, RefreshCw, Sparkles, X } from 'lucide-react';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Button } from '@/components/ui/button';
import { PlatformBadge } from '@/features/watchlist/components/PlatformLogo';
import type { LibraryType } from '@/features/watchlist/library-state';
import {
  clearTonightSnoozes,
  pickForTonight,
  readTonightSnoozes,
  snoozeForTonight,
  TONIGHT_DURATION_OPTIONS,
  type TonightDuration,
} from '@/features/watchlist/tonight-picker';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import { displayTitle } from '@/features/watchlist/watchlist-utils';
import { cn } from '@/lib/utils';

interface TonightSectionProps {
  type: LibraryType;
  onSelect: (ref: { entityType: 'movie' | 'tv_show'; entityId: number }) => void;
}

export function TonightSection({ type, onSelect }: TonightSectionProps) {
  const { watchlist, favourites, subscribedPlatforms, loading } = useWatchlist();
  const [duration, setDuration] = useState<TonightDuration>('any');
  const [onlySubscribed, setOnlySubscribed] = useState(false);
  const [offset, setOffset] = useState(0);
  const [snoozedKeys, setSnoozedKeys] = useState<Set<string>>(() => readTonightSnoozes());

  const hasSubs = subscribedPlatforms !== null && subscribedPlatforms.size > 0;
  const maxMinutes = TONIGHT_DURATION_OPTIONS.find((opt) => opt.key === duration)?.maxMinutes ?? null;

  const { picks, totalCandidates } = useMemo(
    () =>
      pickForTonight({
        watchlist,
        favourites,
        subscribedPlatforms,
        type,
        maxMinutes,
        onlySubscribed: hasSubs && onlySubscribed,
        snoozedKeys,
        offset,
        limit: 3,
      }),
    [watchlist, favourites, subscribedPlatforms, type, maxMinutes, hasSubs, onlySubscribed, snoozedKeys, offset],
  );

  if (loading && watchlist.length === 0) return null;

  const handleSnooze = (key: string) => {
    setSnoozedKeys(snoozeForTonight(key));
  };

  const handleResetSnoozes = () => {
    setSnoozedKeys(clearTonightSnoozes());
    setOffset(0);
  };

  return (
    <section
      aria-labelledby="today-tonight-heading"
      className="shrink-0 rounded-2xl border border-border/60 bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
          <h2 id="today-tonight-heading" className="news-pane-heading">
            <DotMatrixText text="WATCH TONIGHT" size="sm" />
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Available time" className="inline-flex flex-wrap items-center gap-1 rounded-full border border-border/60 bg-muted/40 p-1">
            {TONIGHT_DURATION_OPTIONS.map((opt) => {
              const active = duration === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setDuration(opt.key);
                    setOffset(0);
                  }}
                  className={cn(
                    't-press inline-flex min-h-8 items-center gap-1 rounded-full px-3 text-xs font-medium transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active
                      ? 'bg-background text-foreground shadow-sm border border-border/60'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {opt.key === 'any' ? null : <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />}
                  {opt.label}
                </button>
              );
            })}
          </div>

          {hasSubs && (
            <button
              type="button"
              aria-pressed={onlySubscribed}
              onClick={() => {
                setOnlySubscribed((prev) => !prev);
                setOffset(0);
              }}
              className={cn(
                't-press inline-flex min-h-9 items-center rounded-full border px-3 text-xs font-medium transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                onlySubscribed
                  ? 'border-primary/60 bg-primary/10 text-foreground'
                  : 'border-border/60 bg-muted/40 text-muted-foreground hover:text-foreground',
              )}
            >
              My services
            </button>
          )}

          {totalCandidates > picks.length && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 gap-2 rounded-full px-3 text-xs"
              onClick={() => setOffset((prev) => prev + 1)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Another pick
            </Button>
          )}
        </div>
      </div>

      {picks.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs text-muted-foreground">
          <span>No saved titles match that filter right now.</span>
          {snoozedKeys.size > 0 && (
            <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={handleResetSnoozes}>
              Restore {snoozedKeys.size} snoozed for tonight
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {picks.map((pick) => {
            const title = displayTitle(pick.item.title, pick.item.year);
            const platformToShow = pick.subscribedPlatform ?? pick.item.streaming_platform;
            return (
              <div
                key={pick.key}
                className="group relative flex items-center gap-3 rounded-xl border border-border/60 bg-background/60 p-3 transition-colors hover:border-border"
              >
                <button
                  type="button"
                  onClick={() => onSelect({ entityType: pick.entityType, entityId: pick.entityId })}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                >
                  <div className="aspect-[2/3] w-12 shrink-0 overflow-hidden rounded-md bg-muted">
                    {pick.item.image_url ? (
                      <img
                        src={pick.item.image_url}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                        {pick.kind === 'continue' ? 'Continue' : 'Saved'}
                      </span>
                      {platformToShow && platformToShow !== 'Online' && (
                        <PlatformBadge platform={platformToShow} size={14} />
                      )}
                    </div>
                    <p className="truncate text-sm font-medium text-foreground">{title}</p>
                    <p className="truncate text-xs text-muted-foreground" title={pick.reason}>
                      {pick.reason}
                    </p>
                  </div>
                </button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Not tonight: ${title}`}
                  title="Not tonight (hides for 24 hours)"
                  onClick={() => handleSnooze(pick.key)}
                  className="h-9 w-9 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            );
          })}
        </div>
      )}

      {picks.length > 0 && snoozedKeys.size > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleResetSnoozes}
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Restore {snoozedKeys.size} hidden for tonight
          </button>
        </div>
      )}
    </section>
  );
}
