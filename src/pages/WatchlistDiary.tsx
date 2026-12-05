import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/contexts/AuthContext';
import { DiaryHeatmap } from '@/features/watchlist/components/diary/DiaryHeatmap';
import { DiaryList } from '@/features/watchlist/components/diary/DiaryList';
import { WatchHistoryImport } from '@/features/watchlist/components/import/WatchHistoryImport';
import { YearReviewView } from '@/features/watchlist/components/diary/YearReviewView';
import { SectionFailure } from '@/features/watchlist/components/SectionFailure';
import { WatchlistNav } from '@/features/watchlist/components/WatchlistNav';
import { SegmentedControl } from '@/features/watchlist/components/SegmentedControl';
import { buildDiary, type DiaryRow } from '@/features/watchlist/diary';
import { diaryQueryOptions } from '@/features/watchlist/diary-query';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import { buildYearReview, yearsWithData, type RatedThing } from '@/features/watchlist/year-review';
import { cn } from '@/lib/utils';

type Tab = 'diary' | 'year' | 'stats';
const TABS: { key: Tab; label: string }[] = [
  { key: 'diary', label: 'DIARY' },
  { key: 'year', label: 'YEAR IN REVIEW' },
  { key: 'stats', label: 'STATS' },
];

export default function WatchlistDiary() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: Tab = searchParams.get('tab') === 'year' ? 'year' : 'diary';
  const setTab = (next: Tab) => {
    if (next === 'stats') {
      navigate('/watchlist/facts');
      return;
    }
    setSearchParams(next === 'year' ? { tab: 'year' } : {}, { replace: true });
  };
  const [pickedYear, setPickedYear] = useState<number | null>(null);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const { isAdmin } = useAuth();
  const { watchlist, setWatchedDates } = useWatchlist();
  const queryClient = useQueryClient();
  const { data, isPending, isError } = useQuery(diaryQueryOptions);
  // Hidden titles are the owner's own shelf, so visitors see none of their
  // watches or scores.
  const records = useMemo(
    () => (data?.records ?? []).filter((record) => isAdmin || !record.hidden),
    [data, isAdmin],
  );

  const undated = data?.undated ?? 0;
  const diary = useMemo(() => ({ ...buildDiary(records), undated }), [records, undated]);
  const filteredDiary = useMemo(
    () => (selectedDay ? { ...diary, days: diary.days.filter((entry) => entry.day === selectedDay) } : diary),
    [diary, selectedDay],
  );
  const years = useMemo(() => yearsWithData(records), [records]);
  const year = pickedYear !== null && years.includes(pickedYear) ? pickedYear : years[0];

  const ratings = useMemo(() => {
    const things: RatedThing[] = [];
    for (const item of watchlist) {
      if (!isAdmin && item.library_state === 'hidden') continue;
      if (item.category === 'Movies' && item.personal_rating != null) {
        things.push({ kind: 'movie', titleId: item.id, title: item.title, poster: item.image_url ?? null, rating: item.personal_rating });
      }
      for (const season of item.seasons ?? []) {
        if (season.personal_rating != null) {
          things.push({ kind: 'season', titleId: item.id, title: item.title, poster: item.image_url ?? null, seasonNumber: season.season_number, rating: season.personal_rating });
        }
      }
    }
    return things;
  }, [watchlist, isAdmin]);

  const review = useMemo(
    () => (year === undefined ? null : { ...buildYearReview({ records, ratings, year }), undated }),
    [records, ratings, year, undated],
  );

  const setDate = async (row: DiaryRow, watchedAt: string | null) => {
    try {
      for (const kind of ['episode', 'movie'] as const) {
        const ids = row.records.filter((record) => record.kind === kind).map((record) => record.id);
        if (ids.length > 0) await setWatchedDates(kind, ids, watchedAt);
      }
    } finally {
      // Also after a failure: part of the row may already have been saved.
      await queryClient.invalidateQueries({ queryKey: diaryQueryOptions.queryKey });
    }
  };

  const toolbar = (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <WatchlistNav current="diary" />
      <div data-slot="diary-actions" className="ml-auto">
        <WatchHistoryImport />
      </div>
    </div>
  );

  return (
    <AppShell title="Watchlist" subtitle="Diary" toolbar={toolbar}>
      <div className="space-y-4">
        <SegmentedControl label="Diary view" options={TABS} value={tab} onChange={setTab} />

      {isPending && (
        <div role="status" aria-label="Loading the diary" className="space-y-3">
          {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />)}
        </div>
      )}
      {isError && <SectionFailure>Could not load the diary</SectionFailure>}

      {data && tab === 'diary' && (
        <div className="space-y-4">
          {year !== undefined && (
            <DiaryHeatmap
              days={diary.days}
              years={years}
              year={year}
              onYearChange={(nextYear) => {
                setPickedYear(nextYear);
                setSelectedDay(null);
              }}
              selectedDay={selectedDay}
              onSelectDay={setSelectedDay}
            />
          )}
          <DiaryList diary={filteredDiary} onSetDate={isAdmin ? setDate : undefined} />
        </div>
      )}

      {data && tab === 'year' && (
        review && year !== undefined ? (
          <div className="space-y-6">
            <label className="flex items-center gap-3 text-sm">
              <span>Year</span>
              <Select value={String(year)} onValueChange={(value) => setPickedYear(Number(value))}>
                <SelectTrigger className="h-11 w-32 rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
            </label>
            <YearReviewView review={review} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing in the diary yet.</p>
        )
      )}
      </div>
    </AppShell>
  );
}
