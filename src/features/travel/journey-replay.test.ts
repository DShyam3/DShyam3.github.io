import { expect, it } from 'vitest';
import { advanceReplay, advanceStill, arrivalHold, replayDuration, replayProgress, seekReplay } from './journey-replay';

const durations = [replayDuration(5500), replayDuration(35)];
const start = { legIndex: 0, elapsed: 0, paused: false };

it('holds the exact position on pause, seek and resume at a different speed', () => {
    for (const fraction of [0, 0.12, 0.5, 0.84, 1]) {
        const paused = seekReplay(1, fraction, durations[1]);
        expect(replayProgress(paused.elapsed, durations[1])).toBeCloseTo(fraction);
        expect(advanceReplay(paused, durations, 200)).toBe(paused);
        expect(advanceReplay({ ...paused, paused: false }, durations, 32)?.elapsed).toBeCloseTo(paused.elapsed + 32);
    }
});

it('holds the arrival, carries excess time to the next journey and ends after the final stop', () => {
    const [first, second] = durations;
    expect(replayProgress(first + 200, first)).toBe(1);
    expect(advanceReplay(start, durations, first + arrivalHold - 1)?.legIndex).toBe(0);
    expect(advanceReplay(start, durations, first + arrivalHold + 42)).toEqual({ ...start, legIndex: 1, elapsed: 42 });
    expect(advanceReplay(start, durations, first + second + 2 * arrivalHold)).toBeNull();
    expect(advanceReplay(start, [], 1)).toBeNull();
});

it('advances reduced-motion stills after a fractional seek, including the final journey', () => {
    const paused = seekReplay(0, 0.1, replayDuration(323));
    expect(advanceStill(paused, 2)).toBe(paused);
    const resumed = { ...paused, paused: false };
    expect(advanceStill(resumed, 2)).toEqual({ ...start, legIndex: 1 });
    expect(advanceStill(resumed, 1)).toBeNull();
});
