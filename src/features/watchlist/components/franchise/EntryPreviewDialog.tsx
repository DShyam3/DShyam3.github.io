import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Loader2, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { useWorkspaceInspector } from '@/contexts/WorkspaceInspectorContext';
import { previewSlug, useTitleInAddress } from '../../useTitleInAddress';
import { useTMDB } from '@/features/watchlist/useTMDB';
import type { OrderEntryView } from '@/features/watchlist/franchise';
import type { WatchedWhen } from '@/features/watchlist/watched-when';
import { formatRuntime } from '@/features/watchlist/watchlist-utils';
import { PlatformBadge } from '@/features/watchlist/components/PlatformLogo';
import { TmdbLogo } from '@/features/watchlist/components/ScoreLogos';
import { TrailerButton } from '@/features/watchlist/components/TrailerButton';
import { WatchedWhenMenu } from '@/features/watchlist/components/WatchedWhenMenu';
import { CreditsList } from '@/features/watchlist/components/WatchlistDetailParts';

type Detail = NonNullable<Awaited<ReturnType<ReturnType<typeof useTMDB>['getMovieDetails']>>>;

const HERO_SCORE =
  "relative inline-flex h-6 cursor-pointer items-center gap-1 rounded font-mono text-sm font-semibold tabular-nums text-white transition-opacity [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white [@media(pointer:coarse)]:before:absolute [@media(pointer:coarse)]:before:-inset-y-3 [@media(pointer:coarse)]:before:inset-x-0 [@media(pointer:coarse)]:before:content-['']";

export interface TmdbPreviewBodyProps {
  title: string;
  mediaType: 'movie' | 'tv';
  tmdbId: number;
  poster: string | null | undefined;
  metaText?: string | null;
  detail: Detail | null;
  fallbackOverview?: string | null;
  loading?: boolean;
  error?: boolean;
  badgeText?: string | null;
  reason?: { text: string; emphasize?: boolean } | null;
  errorMessage?: string | null;
  actions?: ReactNode;
  onPosterError?: () => void;
}

/** Shared Atmospheric Hero + Split-Column Synopsis/Credits body for titles not yet in the library. */
export function TmdbPreviewBody({
  title,
  mediaType,
  tmdbId,
  poster,
  metaText,
  detail,
  fallbackOverview,
  loading = false,
  error = false,
  badgeText,
  reason,
  errorMessage,
  actions,
  onPosterError,
}: TmdbPreviewBodyProps) {
  const isTVShow = mediaType === 'tv';
  const backdropUrl = detail?.backdrop ?? undefined;
  const overview =
    detail?.overview ||
    fallbackOverview ||
    (loading ? 'Loading…' : error ? 'Could not load details from TMDB.' : 'No synopsis available.');
  const leads = isTVShow ? detail?.creators ?? undefined : detail?.directors ?? undefined;
  const cast = detail?.top_cast ?? undefined;
  const hasCredits = Boolean(leads?.length || cast?.length);
  const runtimeLabel = !isTVShow && detail?.runtime ? formatRuntime(detail.runtime) : '';
  const tmdbUrl = `https://www.themoviedb.org/${isTVShow ? 'tv' : 'movie'}/${tmdbId}`;

  return (
    <div className="space-y-4">
      <div className="dark relative -mx-4 -mt-4 overflow-hidden bg-slate-950 px-4 pb-4 pt-5 text-white">
        {backdropUrl ? (
          <img
            src={backdropUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[50%_20%] opacity-55"
          />
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/92 via-black/55 to-black/25"
        />

        <div className="relative flex items-end gap-4">
          {poster ? (
            <div className="relative h-[126px] w-[84px] shrink-0 overflow-hidden rounded-lg border border-white/20 bg-black/40 shadow-md">
              <img
                src={poster}
                alt={title}
                className="h-full w-full object-cover"
                onError={onPosterError}
              />
              <TrailerButton
                variant="poster-overlay"
                trailerKey={detail?.trailer_key}
                title={title}
              />
            </div>
          ) : null}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] uppercase tracking-wider text-white/80">
              {detail?.platform ? (
                <span className="inline-flex items-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  <PlatformBadge platform={detail.platform} size={15} />
                </span>
              ) : null}
              {metaText ? <span>{detail?.platform ? '· ' : ''}{metaText}</span> : null}
              {isTVShow && detail?.season_count ? (
                <span>
                  · {detail.season_count} season{detail.season_count === 1 ? '' : 's'}
                </span>
              ) : null}
              {runtimeLabel ? <span className="normal-case">· {runtimeLabel}</span> : null}
            </div>

            <h2 className="font-serif text-base font-semibold leading-tight text-white">
              {title}
            </h2>

            {detail?.genres && detail.genres.length > 0 ? (
              <p className="truncate text-[11px] text-white/75">{detail.genres.join(' · ')}</p>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs [text-shadow:0_1px_2px_rgb(0_0_0/0.6)]">
              {detail?.tmdb_rating != null && detail.tmdb_rating > 0 ? (
                <a
                  href={tmdbUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`TMDB ${detail.tmdb_rating.toFixed(1)}, on TMDB (opens in a new tab)`}
                  className={HERO_SCORE}
                >
                  <TmdbLogo className="h-5 w-11" />
                  {detail.tmdb_rating.toFixed(1)}
                </a>
              ) : null}
              {detail?.series_status ? (
                <span className="font-medium text-white/85">{detail.series_status}</span>
              ) : null}
              {badgeText ? (
                <span className="text-white/70">{badgeText}</span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {reason ? (
        <p
          className={cn(
            'border-l-2 pl-3 text-xs leading-relaxed',
            reason.emphasize
              ? 'border-primary font-medium text-primary'
              : 'border-border text-foreground/90',
          )}
        >
          {reason.text}
        </p>
      ) : null}

      <div
        className={cn(
          'grid grid-cols-1 gap-3 text-xs',
          hasCredits && 'sm:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] sm:items-start',
        )}
      >
        <p className="leading-relaxed text-muted-foreground">{overview}</p>
        {hasCredits ? (
          <CreditsList
            layout="column"
            kind={mediaType}
            leads={leads}
            cast={cast}
            className="border-t border-border/60 pt-3 sm:border-l sm:border-t-0 sm:pl-3 sm:pt-0"
          />
        ) : null}
      </div>

      {errorMessage ? (
        <p role="alert" className="text-xs text-destructive">
          {errorMessage}
        </p>
      ) : null}

      {actions ? (
        <div className="border-t border-border/50 pt-4">{actions}</div>
      ) : null}
    </div>
  );
}

/** TMDB preview inspector for a franchise/collection entry that is not in the library yet. */
export function EntryPreviewDialog({
  fromAddress = false,
  entry,
  onOpenChange,
  onAddToLibrary,
  onSeenIt,
  onDismiss,
  adding = false,
}: {
  fromAddress?: boolean;
  entry: OrderEntryView;
  onOpenChange: (open: boolean) => void;
  onAddToLibrary?: (entry: OrderEntryView) => Promise<void> | void;
  onSeenIt?: (entry: OrderEntryView, when: WatchedWhen) => Promise<void> | void;
  onDismiss?: (entry: OrderEntryView) => void;
  adding?: boolean;
}) {
  const instanceId = useId();
  useTitleInAddress(previewSlug(entry.mediaType, entry.tmdbId), instanceId, !fromAddress, () => onOpenChange(false));
  const { claimDockedDetail, updateDockedDetail, releaseDockedDetail } = useWorkspaceInspector();
  const claimedKeyRef = useRef<string | null>(null);
  const { getMovieDetails } = useTMDB();
  const { data: detail = null, isPending: loading, isError: error } = useQuery<Detail>({
    // Not getMovieDetails' own key: a fetchQuery on the key this query is
    // fetching joins its own in-flight promise and never settles, and the
    // Add / Seen it lookup on that key would hang with it.
    queryKey: ['watchlist', 'entry-preview-details', entry.mediaType, entry.tmdbId],
    staleTime: 30 * 60 * 1000,
    queryFn: async () => {
      const details = await getMovieDetails(entry.tmdbId, entry.mediaType);
      if (!details) throw new Error('TMDB details unavailable');
      return details;
    },
  });

  const isTVShow = entry.mediaType === 'tv';
  const entryKey = `${entry.mediaType}:${entry.tmdbId}`;
  const poster = detail?.poster || entry.poster;
  const year = detail?.release_year?.toString() || entry.releaseDate?.slice(0, 4);
  const releaseDate = detail?.release_date?.slice(0, 10) || entry.releaseDate?.slice(0, 10) || '';
  const todayIso = new Date().toLocaleDateString('en-CA');
  const released = !releaseDate || releaseDate <= todayIso;

  useEffect(() => {
    const dock = claimedKeyRef.current === entryKey ? updateDockedDetail : claimDockedDetail;
    claimedKeyRef.current = entryKey;
    dock(instanceId, {
      id: `entry-preview-${entry.mediaType}-${entry.tmdbId}-${instanceId}`,
      eyebrow: isTVShow ? 'TV Series Inspector' : 'Movie Inspector',
      title: detail?.title || entry.title,
      onClose: () => onOpenChange(false),
      onReplaced: () => onOpenChange(false),
      node: (
        <TmdbPreviewBody
          title={detail?.title || entry.title}
          mediaType={entry.mediaType}
          tmdbId={entry.tmdbId}
          poster={poster}
          metaText={year || (isTVShow ? 'Series' : 'Film')}
          detail={detail}
          loading={loading}
          error={error}
          badgeText="Not in library"
          actions={
            (onAddToLibrary || onSeenIt || onDismiss) ? (
              <div className="flex flex-wrap gap-2">
                {onAddToLibrary ? (
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-10"
                    disabled={adding}
                    onClick={async () => {
                      await onAddToLibrary(entry);
                      onOpenChange(false);
                    }}
                  >
                    {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                    {adding ? 'Adding…' : 'Add to watchlist'}
                  </Button>
                ) : null}
                {onSeenIt && released ? (
                  <WatchedWhenMenu
                    releaseDate={releaseDate || undefined}
                    releaseText={isTVShow ? "On each episode's air date" : undefined}
                    disabled={adding}
                    onPick={async (when) => {
                      await onSeenIt(entry, when);
                      onOpenChange(false);
                    }}
                    variant="outline"
                    size="sm"
                    className="min-h-10 text-sm"
                  >
                    <Check className="h-4 w-4" />
                    Seen it
                  </WatchedWhenMenu>
                ) : null}
                {onDismiss ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="min-h-10"
                    disabled={adding}
                    onClick={() => {
                      onDismiss(entry);
                      onOpenChange(false);
                    }}
                  >
                    <X className="h-4 w-4" />
                    Not interested
                  </Button>
                ) : null}
              </div>
            ) : null
          }
        />
      ),
    });
  }, [
    instanceId,
    entryKey,
    entry,
    isTVShow,
    poster,
    year,
    releaseDate,
    released,
    detail,
    loading,
    error,
    adding,
    onOpenChange,
    onAddToLibrary,
    onSeenIt,
    onDismiss,
    claimDockedDetail,
    updateDockedDetail,
  ]);

  useEffect(() => {
    return () => {
      claimedKeyRef.current = null;
      releaseDockedDetail(instanceId);
    };
  }, [instanceId, releaseDockedDetail]);

  return null;
}
