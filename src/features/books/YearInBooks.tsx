import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { openRecord } from '@/collections/record-address';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { BarList } from '@/components/ui/bar-list';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ColumnCard } from '@/components/ui/column-card';
import { InfoTip } from '@/components/ui/info-tip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useChoice } from '@/hooks/useChoice';
import type { BookRow } from './books';
import { buildYearInBooks, daysToRead, yearsOfBooks } from './year-in-books';

const SHOWN = 5;
const MONTHS = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(2000, i, 1)));
const SHORT_MONTHS = MONTHS.map((name) => name.slice(0, 3));

const number = (value: number) => value.toLocaleString('en-GB');
const counted = (value: number, noun: string) => `${number(value)} ${noun}${value === 1 ? '' : 's'}`;

function Figure({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-matrix text-3xl font-black leading-tight tabular-nums text-foreground sm:text-4xl">{value}</dd>
      {detail && <dd className="text-xs text-muted-foreground">{detail}</dd>}
    </div>
  );
}

/** The year in finished books, under the shelf. Visitors see it once there is one with a date. */
export function YearInBooks({ books: all, canEdit }: { books: BookRow[]; canEdit: boolean }) {
  const navigate = useNavigate();
  const years = yearsOfBooks(all);
  const [picked, setPicked] = useChoice<string>('year', years.map(String), '');
  const [whole, setWhole] = useState(false);
  if (years.length === 0 && !canEdit) return null;

  const year = picked ? Number(picked) : years[0];
  const review = year === undefined ? null : buildYearInBooks(all, year);
  return (
    <section aria-labelledby="year-in-books" className="space-y-4 pb-8 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/50 pb-4">
        <div className="flex min-w-0 items-center gap-2">
          <h2 id="year-in-books" className="text-[1.4rem] leading-tight"><DotMatrixText text="Year in books" size="sm" /></h2>
          <InfoTip title="Year in books">
            <p>A book counts in the year it was finished, so one without a finish date is not here.</p>
            <p>Days run from the day it was started to the day it was finished, both counted. Pages a day come from those books only.</p>
          </InfoTip>
        </div>
        {year !== undefined && (years.length > 1 ? (
          <Select value={String(year)} onValueChange={(next) => { setPicked(next); setWhole(false); }}>
            <SelectTrigger aria-label="Year" className="h-11 w-32 rounded-lg"><SelectValue /></SelectTrigger>
            <SelectContent>{years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
          </Select>
        ) : <p className="text-sm tabular-nums text-muted-foreground">{year}</p>)}
      </div>
      {!review ? (
        <p className="text-sm text-muted-foreground">Starts with the next book you finish here. A finished book can also be given its date in the editor.</p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,max(18rem,calc(50%_-_0.75rem))),1fr))] items-start gap-4 lg:gap-6">
          <Card className="surface-card col-span-full">
            <CardContent className="p-4 sm:p-6">
              <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4 lg:gap-6">
                <Figure label="Books" value={number(review.books.length)} />
                <Figure label="Pages" value={number(review.pages)} detail={review.withoutPages > 0 ? `${review.withoutPages} without a page count` : undefined} />
                {review.typicalDays !== null && <Figure label="A typical book" value={counted(review.typicalDays, 'day')} />}
                {review.pagesADay !== null && <Figure label="Pages a day" value={number(review.pagesADay)} detail="while reading" />}
              </dl>
            </CardContent>
          </Card>
          <ColumnCard
            title="By month" unit="books finished" names={MONTHS} short={SHORT_MONTHS}
            values={review.months.map((month) => month.books)} format={number}
            spoken={(value, i) => `${counted(value, 'book')}, ${counted(review.months[i].pages, 'page')}`}
          />
          <Card className="surface-card">
            <CardHeader><CardTitle className="text-base">Subjects</CardTitle></CardHeader>
            <CardContent><BarList data={review.subjects.map(({ name, books }) => ({ name, value: books }))} /></CardContent>
          </Card>
          <Card className="surface-card col-span-full">
            <CardHeader><CardTitle className="text-base">Finished</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <ul className="divide-y divide-border/50">
                {(whole ? review.books : review.books.slice(0, SHOWN)).map((book) => {
                  const days = daysToRead(book);
                  return (
                    <li key={book.id} className="first:-mt-2 last:-mb-2">
                      <button
                        type="button"
                        onClick={() => openRecord(navigate, book.id)}
                        className="flex min-h-11 w-full items-center justify-between gap-4 rounded-md py-2 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:underline"
                      >
                        <span className="min-w-0">
                          <span className="block break-words font-medium text-foreground">{book.title}</span>
                          <span className="block break-words text-xs text-muted-foreground">{book.author}</span>
                        </span>
                        <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                          {days !== null && <span className="block text-sm font-semibold text-foreground">{counted(days, 'day')}</span>}
                          {book.page_count && <span className="block">{counted(book.page_count, 'page')}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {review.books.length > SHOWN && (
                <Button type="button" variant="outline" size="sm" className="min-h-11 rounded-full px-4 text-xs" aria-expanded={whole} onClick={() => setWhole(!whole)}>
                  {whole ? 'Show fewer' : `Show all ${review.books.length}`}
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </section>
  );
}
