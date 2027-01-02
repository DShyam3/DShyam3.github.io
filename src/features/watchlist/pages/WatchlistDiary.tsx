import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarDays, List } from '@/components/ui/icons';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/contexts/AuthContext';
import { DiaryCalendar } from '@/features/watchlist/components/diary/DiaryCalendar';
import { DiaryHeatmap } from '@/features/watchlist/components/diary/DiaryHeatmap';
import { DiaryList } from '@/features/watchlist/components/diary/DiaryList';
import { HistoryExport } from '@/features/watchlist/components/HistoryExport';
import { WatchHistoryImport } from '@/features/watchlist/components/import/WatchHistoryImport';
import { YearReviewView } from '@/features/watchlist/components/diary/YearReviewView';
import { SectionFailure } from '@/features/watchlist/components/SectionFailure';
import { WatchlistNav } from '@/features/watchlist/components/WatchlistNav';
import { SegmentedControl } from '@/components/shared/SegmentedControl';
import { useChoice } from '@/hooks/useChoice';
import { tabAddress } from '@/lib/last-address';
import { buildDiary, type DiaryRow } from '@/features/watchlist/diary';
import { diaryQueryOptions } from '@/features/watchlist/diary-query';
import { addRewatches } from '@/features/watchlist/rewatch';
import { moveRewatch, rewatchesQuery } from '@/features/watchlist/rewatch-query';
import { calendarDateKey } from '@/features/watchlist/calendar';
import { useWatchlist } from '@/features/watchlist/useWatchlist';
import { buildYearReview, yearsWithData, type RatedThing } from '@/features/watchlist/year-review';

type Tab = 'diary' | 'year' | 'stats';
const TABS: { key: Tab; label: string }[] = [
  { key: 'diary', label: 'Diary' },
  { key: 'year', label: 'Year in review' },
  { key: 'stats', label: 'Stats' },
];

type DiaryMode = 'calendar' | 'list';

export default function WatchlistDiary() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [tab, showTab] = useChoice<Tab>('tab', ['year'], 'diary');
  const setTab = (next: Tab) => {
    if (next === 'stats') {
      navigate(tabAddress('/watchlist/facts', pathname));
      return;
    }
    showTab(next);
  };
  const [diaryMode, setDiaryMode] = useChoice<DiaryMode>('mode', ['list'], 'calendar');
  const [pickedMonth, setPickedMonth] = useChoice<string>('month', /^\d{4}-(0[1-9]|1[0-2])$/, '');
  const [pickedDay, setPickedDay] = useChoice<string>('day', /^\d{4}-\d\d-\d\d$/, '');
  const selectedDay = pickedDay || null;
  const setSelectedDay = (day: string | null) => setPickedDay(day ?? '');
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

  const rewatches = useQuery({ ...rewatchesQuery, enabled: isAdmin });
  const again = useMemo(() => (isAdmin ? rewatches.data ?? [] : []), [rewatches.data, isAdmin]);
  const undated = data?.undated ?? 0;
  const diary = useMemo(() => addRewatches({ ...buildDiary(records), undated }, again), [records, undated, again]);
  const filteredDiary = useMemo(
    () => (selectedDay ? { ...diary, days: diary.days.filter((entry) => entry.day === selectedDay) } : diary),
    [diary, selectedDay],
  );
  const years = useMemo(
    () => [...new Set([...yearsWithData(records), ...again.map((r) => Number(r.watchedOn.slice(0, 4)))])].sort((a, b) => b - a),
    [records, again],
  );
  const [pickedYear, setPickedYear] = useChoice<string>('year', years.map(String), '');
  const year = pickedYear ? Number(pickedYear) : years[0];

  const defaultMonth = useMemo(() => {
    const latest = diary.days[0]?.day;
    if (latest) {
      const [y, m] = latest.split('-').map(Number);
      return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [diary.days]);

  const activeMonth = pickedMonth ? { year: Number(pickedMonth.slice(0, 4)), month: Number(pickedMonth.slice(5)) - 1 } : defaultMonth;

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

  // The year's totals are of first watches, so rewatches are only counted here.
  const rewatchedInYear = again.filter((r) => r.watchedOn.startsWith(`${year}-`)).length;

  const releaseDateFor = useMemo(() => {
    const movieReleases = new Map<string, string>();
    const episodeReleases = new Map<number, string>();
    for (const item of watchlist) {
      if (item.category === 'Movies' && item.release_date) {
        movieReleases.set(item.id, item.release_date.slice(0, 10));
      } else if (item.category === 'TV Shows') {
        for (const season of item.seasons ?? []) {
          for (const ep of season.episodes ?? []) {
            if (ep.release_date) episodeReleases.set(ep.id, ep.release_date.slice(0, 10));
          }
        }
      }
    }
    return (row: DiaryRow): string | null => {
      if (row.kind === 'movie') return movieReleases.get(row.titleId) ?? null;
      for (const rec of row.records) {
        const d = episodeReleases.get(rec.id);
        if (d) return d;
      }
      return null;
    };
  }, [watchlist]);

  const setDate = async (row: DiaryRow, watchedAt: string | null) => {
    if (row.rewatch) {
      // Never watched_at: the first watch stays as it was.
      if (watchedAt === null) return;
      if (await moveRewatch(row.rewatch.id, calendarDateKey(new Date(watchedAt))) === 'already') toast('Already logged');
      await queryClient.invalidateQueries({ queryKey: rewatchesQuery.queryKey });
      return;
    }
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

  const handleSelectDay = (day: string | null) => {
    setSelectedDay(day);
    if (day) {
      setPickedYear(day.slice(0, 4));
      setPickedMonth(day.slice(0, 7));
    }
  };

  const handleMonthChange = (nextYear: number, nextMonth: number) => {
    setPickedMonth(`${nextYear}-${String(nextMonth + 1).padStart(2, '0')}`);
    if (years.includes(nextYear)) setPickedYear(String(nextYear));
  };

  const toolbar = (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <WatchlistNav current="diary" />
      <div data-slot="diary-actions" className="ml-auto flex flex-wrap gap-2">
        <HistoryExport />
        <WatchHistoryImport />
      </div>
    </div>
  );

  return (
    <AppShell title="Watchlist" subtitle="Diary" toolbar={toolbar}>
      <div className="space-y-4 pb-8 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <SegmentedControl label="Diary view" options={TABS} value={tab} onChange={setTab} />
          {data && tab === 'diary' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 gap-2 rounded-full px-4 text-xs"
              onClick={() => setDiaryMode(diaryMode === 'calendar' ? 'list' : 'calendar')}
            >
              {diaryMode === 'calendar' ? (
                <>
                  <List className="h-4 w-4" aria-hidden="true" />
                  <span>List view</span>
                </>
              ) : (
                <>
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  <span>Calendar view</span>
                </>
              )}
            </Button>
          )}
        </div>

        {isPending && (
          <div role="status" aria-label="Loading the diary" className="space-y-4">
            {Array.from({ length: 5 }, (_, i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />)}
          </div>
        )}
        {isError && <SectionFailure>Could not load the diary</SectionFailure>}
        {rewatches.isError && <SectionFailure>Could not load rewatches</SectionFailure>}

        {data && tab === 'diary' && (
          diaryMode === 'calendar' ? (
            <div className="grid grid-cols-1 items-start gap-4 lg:gap-6 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
              <DiaryCalendar
                days={diary.days}
                undated={diary.undated}
                year={activeMonth.year}
                monthIndex={activeMonth.month}
                selectedDay={selectedDay}
                onMonthChange={handleMonthChange}
                onSelectDay={handleSelectDay}
                onSetDate={isAdmin ? setDate : undefined}
                releaseDateFor={releaseDateFor}
              />
              {year !== undefined && (
                <DiaryHeatmap
                  days={diary.days}
                  years={years}
                  year={year}
                  activeMonth={activeMonth.year === year ? activeMonth.month : undefined}
                  onYearChange={(nextYear) => {
                    setPickedYear(String(nextYear));
                    setSelectedDay(null);
                    setPickedMonth(`${nextYear}-01`);
                  }}
                  selectedDay={selectedDay}
                  onSelectDay={handleSelectDay}
                  onSelectMonth={(y, m) => {
                    handleMonthChange(y, m);
                    setSelectedDay(null);
                  }}
                />
              )}
            </div>
          ) : (
            <div className="space-y-4 lg:space-y-6">
              {year !== undefined && (
                <DiaryHeatmap
                  days={diary.days}
                  years={years}
                  year={year}
                  onYearChange={(nextYear) => {
                    setPickedYear(String(nextYear));
                    setSelectedDay(null);
                  }}
                  selectedDay={selectedDay}
                  onSelectDay={handleSelectDay}
                  onSelectMonth={(y, m) => {
                    handleMonthChange(y, m);
                    setSelectedDay(null);
                    setDiaryMode('calendar');
                  }}
                />
              )}
              <DiaryList diary={filteredDiary} onSetDate={isAdmin ? setDate : undefined} releaseDateFor={releaseDateFor} />
            </div>
          )
        )}

        {data && tab === 'year' && (
          review && year !== undefined ? (
            <div className="space-y-4 lg:space-y-6">
              <label className="flex items-center gap-3 text-sm">
                <span>Year</span>
                <Select value={String(year)} onValueChange={setPickedYear}>
                  <SelectTrigger className="h-11 w-32 rounded-lg">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                  </SelectContent>
                </Select>
              </label>
              {rewatchedInYear > 0 && <p className="text-sm text-muted-foreground">{rewatchedInYear} {rewatchedInYear === 1 ? 'rewatch' : 'rewatches'}, not in the totals below</p>}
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
