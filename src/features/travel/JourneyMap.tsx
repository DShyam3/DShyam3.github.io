import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Crosshair, Pause, Play, SkipBack, SkipForward, SlidersHorizontal, Square } from '@/components/ui/icons';
import { DotMatrixGlobe, type DotMatrixGlobeProps } from '@/features/travel/globe/DotMatrixGlobe';
import type { MapReplayLeg } from '@/features/travel/globe/routeOverlay';
import { Button } from '@/components/ui/button';
import { useMediaQuery } from '@/hooks/use-media-query';
import { formatDate } from '@/lib/format-date';
import { countryName } from './journal-flights';
import { advanceReplay, advanceStill, arrivalHold, replayDuration, replayProgress, seekReplay, type ReplayCursor } from './journey-replay';

export interface JourneyLeg extends MapReplayLeg {
    date: string | null;
    startTime: string | null;
    endTime: string | null;
    carrier: string | null;
    serviceNumber: string | null;
    durationMinutes: number | null;
    durationEstimated: boolean;
}

function Endpoint({ stop }: { stop: JourneyLeg['a'] }) {
    return (
        <span className="flex min-w-0 items-center gap-1" title={stop.label}>
            {stop.country && <img src={`https://flagcdn.com/w40/${stop.country.toLowerCase()}.png`} alt={countryName(stop.country)} width={20} height={14} className="shrink-0 rounded-sm" />}
            <span className="truncate">{stop.country ? stop.code : stop.label}</span>
        </span>
    );
}

const JourneyDetails = memo(function JourneyDetails({ leg, index, count }: { leg: JourneyLeg; index: number; count: number }) {
    const { durationMinutes: minutes, startTime, endTime, carrier, serviceNumber } = leg;
    const duration = minutes ? `${Math.floor(minutes / 60)}h ${minutes % 60}m${leg.durationEstimated ? ' est.' : ''}` : null;
    const service = carrier && serviceNumber?.toLowerCase().startsWith(carrier.toLowerCase())
        ? serviceNumber : [carrier, serviceNumber].filter(Boolean).join(' ');
    const times = startTime && endTime ? `${startTime} → ${endTime}` : startTime;
    const city = (label: string) => label.replace(/\s*\([A-Z]{3}\)$/, '').split(',')[0].trim();
    const route = leg.a.country && leg.b.country ? `${city(leg.a.label)} → ${city(leg.b.label)}` : null;
    const date = formatDate(leg.date);
    const details = [date, route, duration].filter(Boolean).join(' · ');
    const vehicle = [service, leg.vehicleType, times].filter(Boolean).join(' · ');
    return (
        <div className="min-w-0" aria-live="polite" aria-atomic="true">
            <div className="flex items-center gap-2 font-bold">
                <Endpoint stop={leg.a} />
                <ArrowRight className="shrink-0 text-muted-foreground" size={16} aria-label="to" />
                <Endpoint stop={leg.b} />
                <span className="shrink-0 text-xs font-medium text-muted-foreground">{index + 1} / {count}</span>
            </div>
            <p className="min-h-4 truncate text-xs" title={details}>
                <span className="travel-replay-full">{details}</span>
                <span className="travel-replay-short">{[date, duration].filter(Boolean).join(' · ')}</span>
            </p>
            <p className="min-h-4 truncate text-xs text-muted-foreground" title={vehicle}>
                <span className="travel-replay-full">{vehicle}</span>
                <span className="travel-replay-short">{[serviceNumber || carrier, leg.vehicleType].filter(Boolean).join(' · ')}</span>
            </p>
        </div>
    );
});

interface JourneyMapProps extends DotMatrixGlobeProps {
    children: ReactNode;
    legs: JourneyLeg[];
    /** A route filter is on, so the tools that show it start open. */
    filtered: boolean;
    onReplayStart: () => void;
}

// Keep the animation clock local to the map so a frame never rerenders the country list.
export function JourneyMap({ children, legs, filtered, onReplayStart, ...map }: JourneyMapProps) {
    const [cursor, setCursor] = useState<ReplayCursor | null>(null);
    const [follow, setFollow] = useState(true);
    const [speed, setSpeed] = useState(1);
    const cancelFollow = useCallback(() => setFollow(false), []);
    const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
    // Matches the phone breakpoint in TravelPage.css.
    const phone = useMediaQuery('(max-width: 639px)');
    // Until it is pressed it follows the filter, which is only known once the trips have loaded.
    const [pressed, setPressed] = useState<boolean | null>(null);
    const tools = pressed ?? filtered;
    const folded = phone && !tools;
    const durations = useMemo(() => legs.map(leg => replayDuration(leg.distanceKm)), [legs]);
    const leg = cursor && legs[cursor.legIndex];
    const index = cursor?.legIndex ?? 0;
    const duration = durations[index];
    const active = !!leg;
    const playing = active && !cursor?.paused;
    const trigger = useRef<HTMLButtonElement>(null);
    const pause = useRef<HTMLButtonElement>(null);
    const wasActive = useRef(false);

    useEffect(() => {
        if (active) pause.current?.focus({ preventScroll: true });
        else if (wasActive.current && document.activeElement === document.body) trigger.current?.focus({ preventScroll: true });
        wasActive.current = active;
    }, [active]);

    useEffect(() => {
        if (!playing) return;
        // Show one still per journey without an animation loop under reduced motion.
        if (reduced) {
            const delay = duration + arrivalHold;
            const timer = window.setTimeout(() => setCursor(current => current && advanceStill(current, durations.length)), delay / speed);
            return () => window.clearTimeout(timer);
        }
        let previous = performance.now();
        let frame: number;
        const step = (now: number) => {
            const delta = Math.max(0, Math.min(100, now - previous)) * speed;
            previous = now;
            setCursor(current => current && advanceReplay(current, durations, delta));
            frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
        return () => cancelAnimationFrame(frame);
    }, [playing, durations, duration, speed, reduced, index]);

    const progress = !leg || !cursor ? 0 : reduced && playing ? 1 : replayProgress(cursor.elapsed, duration);
    const replay = useMemo(() => active ? { legs, legIndex: index, legProgress: progress, follow } : null,
        [active, legs, index, progress, follow]);
    const skip = (legIndex: number) => setCursor(current => current && { ...current, legIndex, elapsed: 0 });

    return (
        <>
            {leg && cursor ? (
                <div className="travel-replay tabular-nums" role="group" aria-label="Journey replay">
                    <JourneyDetails leg={leg} index={index} count={legs.length} />
                    <div className="travel-replay-controls">
                        <Button type="button" variant="ghost" size="icon" aria-label="Previous journey" title="Previous journey" disabled={!index} onClick={() => skip(index - 1)}>
                            <SkipBack aria-hidden="true" />
                        </Button>
                        <Button ref={pause} type="button" size="icon" aria-label={playing ? 'Pause replay' : 'Resume replay'}
                            onClick={() => setCursor(current => current && {
                                ...current, paused: !current.paused, elapsed: reduced && playing ? duration : current.elapsed,
                            })}>
                            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
                        </Button>
                        <Button type="button" variant="ghost" size="icon" aria-label="Next journey" title="Next journey" disabled={index === legs.length - 1} onClick={() => skip(index + 1)}>
                            <SkipForward aria-hidden="true" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="aria-pressed:bg-card aria-pressed:text-primary" aria-label="Follow journey" aria-pressed={follow} title={follow ? 'Release camera' : 'Follow journey'} onClick={() => setFollow(v => !v)}>
                            <Crosshair aria-hidden="true" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" aria-label={`Playback speed ${speed}x. Switch speed`} onClick={() => setSpeed(v => v === 4 ? 1 : v * 2)}>
                            {speed}×
                        </Button>
                    </div>
                    <Button type="button" variant="outline" size="icon" className="travel-replay-stop" aria-label="Stop journey replay" title="Stop journey replay" onClick={() => setCursor(null)}>
                        <Square aria-hidden="true" />
                    </Button>
                    <div className="col-span-full flex items-center gap-3">
                        <input type="range" className="travel-seek h-11 min-w-0 flex-1 cursor-pointer accent-primary focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label="Journey progress" aria-valuetext={`${Math.round(progress * 100)}% of ${leg.a.label} to ${leg.b.label}`}
                            min={0} max={100} step={1} value={Math.round(progress * 100)}
                            onPointerDown={() => setCursor(seekReplay(index, progress, duration))}
                            onChange={event => setCursor(seekReplay(index, event.currentTarget.valueAsNumber / 100, duration))} />
                        <span className="text-xs text-muted-foreground">{Math.round(leg.distanceKm).toLocaleString('en-GB')} km</span>
                    </div>
                </div>
            ) : (
                <div className="travel-atlas-header" data-folded={folded || undefined}>
                    {children}
                    {phone && (
                        <Button type="button" variant={tools ? 'secondary' : 'outline'} size="icon" className="travel-tools-toggle h-11 w-11"
                            aria-label="Map tools" aria-expanded={tools} onClick={() => setPressed(!tools)}>
                            <SlidersHorizontal aria-hidden="true" />
                        </Button>
                    )}
                    {!!legs.length && (
                        <Button type="button" ref={trigger} size="sm" aria-label="Replay journeys in chronological order"
                            className="text-xs [@media(pointer:coarse)]:min-h-11"
                            onClick={() => {
                                onReplayStart();
                                setFollow(true);
                                setCursor({ legIndex: 0, elapsed: 0, paused: false });
                            }}>
                            <Play aria-hidden="true" /> Replay
                        </Button>
                    )}
                </div>
            )}
            <div className="relative flex min-h-0 flex-1 flex-col">
                <DotMatrixGlobe {...map} foldTools={folded} routeReplay={replay} onReplayFollowCancel={cancelFollow} />
            </div>
        </>
    );
}
