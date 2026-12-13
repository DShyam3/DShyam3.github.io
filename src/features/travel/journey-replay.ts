export interface ReplayCursor {
    legIndex: number;
    elapsed: number;
    paused: boolean;
}

export const arrivalHold = 350;

export function replayDuration(distanceKm: number) {
    return Math.min(4400, 2200 + distanceKm * 0.22);
}

export function replayProgress(elapsed: number, duration: number) {
    return (1 - Math.cos(Math.PI * Math.min(1, elapsed / duration))) / 2;
}

// Invert the easing so the vehicle stays under the thumb and resumes at the same position.
export function seekReplay(legIndex: number, progress: number, duration: number): ReplayCursor {
    return { legIndex, elapsed: duration * Math.acos(1 - 2 * progress) / Math.PI, paused: true };
}

// A reduced-motion timer fires exactly once. Advance by index even after a fractional seek.
export function advanceStill(cursor: ReplayCursor, count: number): ReplayCursor | null {
    if (cursor.paused) return cursor;
    const legIndex = cursor.legIndex + 1;
    return legIndex < count ? { legIndex, elapsed: 0, paused: false } : null;
}

export function advanceReplay(cursor: ReplayCursor, durations: number[], delta: number): ReplayCursor | null {
    if (cursor.paused) return cursor;
    let { legIndex, elapsed } = cursor;
    elapsed += delta;
    while (legIndex < durations.length && elapsed >= durations[legIndex] + arrivalHold) {
        elapsed -= durations[legIndex] + arrivalHold;
        legIndex++;
    }
    return legIndex < durations.length ? { legIndex, elapsed, paused: false } : null;
}
