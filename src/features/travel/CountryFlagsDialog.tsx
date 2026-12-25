import { useEffect, useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { DotMatrixText } from '@/components/dot-matrix/DotMatrixText';
import { PillSwitch } from '@/features/finance/components/PillSwitch';
import { cn } from '@/lib/utils';
import { loadCountriesJson, type CountryEntry } from './useContinentMap';

export type FlagFilterMode = 'all' | 'visited' | 'unvisited';

export interface FlagAtlasEntry {
    code: string;
    name: string;
    capital: string;
    region: string;
    visited: boolean;
}

export function formatCapitals(capital?: string[]): string {
    if (!capital || capital.length === 0) return 'No capital';
    return capital.join(', ');
}

export function buildFlagAtlasEntries(
    countries: readonly CountryEntry[],
    visitedCodes: ReadonlySet<string>,
): FlagAtlasEntry[] {
    return countries
        .map((c) => ({
            code: c.cca2,
            name: c.name.common,
            capital: formatCapitals(c.capital),
            region: c.region,
            visited: visitedCodes.has(c.cca2),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
}

export function filterFlagAtlasEntries(
    entries: readonly FlagAtlasEntry[],
    filter: FlagFilterMode,
    query: string,
): FlagAtlasEntry[] {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
        if (filter === 'visited' && !entry.visited) return false;
        if (filter === 'unvisited' && entry.visited) return false;
        if (!q) return true;
        return (
            entry.name.toLowerCase().includes(q) ||
            entry.capital.toLowerCase().includes(q) ||
            entry.code.toLowerCase().includes(q)
        );
    });
}

interface CountryFlagsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    visitedCodes: ReadonlySet<string>;
    onSelectVisitedCountry?: (code: string, name: string) => void;
}

export function CountryFlagsDialog({
    open,
    onOpenChange,
    visitedCodes,
    onSelectVisitedCountry,
}: CountryFlagsDialogProps) {
    const [countries, setCountries] = useState<CountryEntry[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);
    const [filter, setFilter] = useState<FlagFilterMode>('all');
    const [query, setQuery] = useState('');

    useEffect(() => {
        if (!open || countries.length > 0) return;
        let active = true;
        setLoading(true);
        setError(false);
        loadCountriesJson()
            .then((data) => {
                if (active) setCountries(data);
            })
            .catch(() => {
                if (active) setError(true);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [open, countries.length]);

    const entries = useMemo(
        () => buildFlagAtlasEntries(countries, visitedCodes),
        [countries, visitedCodes],
    );

    const visitedCount = useMemo(
        () => entries.reduce((acc, item) => acc + (item.visited ? 1 : 0), 0),
        [entries],
    );
    const totalCount = entries.length || 250;
    const unvisitedCount = Math.max(0, totalCount - visitedCount);
    const percent = totalCount > 0 ? Math.round((visitedCount / totalCount) * 100) : 0;

    const visibleEntries = useMemo(
        () => filterFlagAtlasEntries(entries, filter, query),
        [entries, filter, query],
    );

    const filterOptions = useMemo(
        () =>
            [
                { key: 'all', label: `All (${totalCount})` },
                { key: 'visited', label: `Visited (${visitedCount})` },
                { key: 'unvisited', label: `Unvisited (${unvisitedCount})` },
            ] as const,
        [totalCount, visitedCount, unvisitedCount],
    );

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-5xl">
                <DialogHeader>
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
                        <DialogTitle>
                            <DotMatrixText text="World flags" size="sm" wrap={false} />
                        </DialogTitle>
                        <span className="text-xs font-mono tabular-nums text-muted-foreground">
                            {visitedCount}/{totalCount} · {percent}%
                        </span>
                    </div>
                    <DialogDescription>
                        All {totalCount} ISO 3166-1 countries &amp; territories in full colour with capitals. Visited places are framed and checked.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <div className="relative grow basis-60">
                        <Search
                            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                            aria-hidden="true"
                        />
                        <Input
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder="Search country, capital, or ISO code…"
                            aria-label="Search country, capital, or ISO code"
                            className="pl-9 pr-9 text-xs"
                        />
                        {query && (
                            <button
                                type="button"
                                onClick={() => setQuery('')}
                                aria-label="Clear search"
                                className="ui-hit-area absolute right-2 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                        )}
                    </div>

                    <PillSwitch
                        label="Filter countries"
                        options={filterOptions}
                        value={filter}
                        onChange={setFilter}
                    />
                </div>

                {loading && entries.length === 0 ? (
                    <p role="status" className="py-8 text-center text-sm text-muted-foreground">
                        Loading countries…
                    </p>
                ) : error ? (
                    <p role="alert" className="py-8 text-center text-sm text-destructive">
                        Could not load the country list.
                    </p>
                ) : visibleEntries.length === 0 ? (
                    <p role="status" className="py-8 text-center text-sm text-muted-foreground">
                        No countries or capitals match that search.
                    </p>
                ) : (
                    <ul
                        className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4"
                        aria-label="World countries and flags"
                    >
                        {visibleEntries.map((entry) => {
                            const flagUrl = `https://flagcdn.com/w160/${entry.code.toLowerCase()}.png`;
                            const cardBody = (
                                <>
                                    <div className="aspect-[3/2] w-full overflow-hidden rounded bg-muted border border-border/40">
                                        <img
                                            src={flagUrl}
                                            alt=""
                                            loading="lazy"
                                            decoding="async"
                                            className="h-full w-full object-cover"
                                            onError={(e) => {
                                                const img = e.currentTarget;
                                                const fallback = `https://flagcdn.com/w80/${entry.code.toLowerCase()}.png`;
                                                if (img.src !== fallback) img.src = fallback;
                                            }}
                                        />
                                    </div>
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex items-baseline justify-between gap-1">
                                            <span
                                                className={cn(
                                                    'min-w-0 text-xs leading-snug [overflow-wrap:anywhere]',
                                                    entry.visited
                                                        ? 'font-semibold text-foreground'
                                                        : 'text-muted-foreground',
                                                )}
                                            >
                                                {entry.name}
                                            </span>
                                            <span
                                                className={cn(
                                                    'inline-flex shrink-0 items-center gap-1 font-mono text-xs',
                                                    entry.visited
                                                        ? 'font-semibold text-primary'
                                                        : 'text-muted-foreground',
                                                )}
                                            >
                                                {entry.visited && <Check className="h-3 w-3" aria-hidden="true" />}
                                                {entry.code}
                                            </span>
                                        </div>
                                        <p className="min-w-0 text-xs leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                                            {entry.capital}
                                            <span className="sr-only">
                                                {entry.visited ? ' — visited' : ' — not visited'}
                                            </span>
                                        </p>
                                    </div>
                                </>
                            );

                            const cardClass = cn(
                                'flex h-full w-full flex-col gap-2 rounded-xl border p-2 text-left transition-colors',
                                entry.visited
                                    ? 'border-primary bg-primary/10 shadow-sm ring-1 ring-primary/40 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-primary/15'
                                    : 'border-border/40 bg-muted/20',
                            );

                            return (
                                <li key={entry.code} className="min-w-0">
                                    {entry.visited && onSelectVisitedCountry ? (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onOpenChange(false);
                                                onSelectVisitedCountry(entry.code, entry.name);
                                            }}
                                            aria-label={`${entry.name}, capital ${entry.capital}, visited. Open on map`}
                                            className={cn(
                                                cardClass,
                                                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                                            )}
                                        >
                                            {cardBody}
                                        </button>
                                    ) : (
                                        <div className={cardClass}>
                                            {cardBody}
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </DialogContent>
        </Dialog>
    );
}
