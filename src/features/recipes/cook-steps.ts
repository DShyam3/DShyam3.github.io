export interface CookStep {
  text: string;
  heading: string | null;
}

// Not followed by a digit, so "1.5 litres" is not step 1.
const NUMBERED = /^\d{1,3}[.)](?!\d)\s*/;

const BULLET = /^[-–•*·]/;
/** "Filling" or "For the sauce:", as against the rest of the step before it. */
const isHeading = (line: string) => /^\p{Lu}/u.test(line) && !line.endsWith('.') && line.length <= 60;

/** The method one step at a time. Every line ends up in a step or in a heading over one. */
export function cookSteps(instructions: string | null): CookStep[] {
  const lines = (instructions ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  if (!lines.some((line) => NUMBERED.test(line))) return lines.map((text) => ({ text, heading: null }));

  const steps: CookStep[] = [];
  let heading: string | null = null;
  let unused = false;
  let afterStep = false;
  for (const line of lines) {
    if (NUMBERED.test(line)) {
      steps.push({ text: line.replace(NUMBERED, ''), heading });
      unused = false;
      afterStep = true;
    } else if (afterStep && (!steps[steps.length - 1].text || !isHeading(line))) {
      // A number alone on its line is followed by its step.
      const last = steps[steps.length - 1];
      last.text = `${last.text}${BULLET.test(line) ? '\n' : ' '}${line}`.trim();
    } else {
      heading = unused ? `${heading} · ${line}` : line;
      unused = true;
      afterStep = false;
    }
  }
  // Nothing follows it to be a heading over.
  if (unused) {
    const last = steps[steps.length - 1];
    last.text = `${last.text} ${heading}`.trim();
  }
  return steps.filter((step) => step.text);
}

export interface CookTimer {
  label: string;
  seconds: number;
}

// Every repeat is bounded, which keeps the match linear.
const FRACTION = String.raw`(?:1\/[234]|2\/3|3\/4|[½¼¾⅓⅔])(?!\d)`;
const NUMBER = String.raw`(?:${FRACTION}|\d{1,6}(?:\.\d{1,2})?(?:\s?(?:and\s)?${FRACTION})?)`;
const DURATION = new RegExp(
  String.raw`(?<![\w./,])(${NUMBER})(?:\s{0,3}(?:-|–|—|\/|to|or)\s{0,3}${NUMBER})?[\s-]{0,3}(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?)\b`,
  'gi',
);
const PARTS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875 };

/** "1½", "1 1/2", "1/2" and "1.5" as a number. */
export function amount(written: string): number {
  let total = 0;
  for (const part of written.match(/\d+\/\d+|\d+(?:\.\d+)?|[½¼¾⅓⅔⅛⅜⅝⅞]/g) ?? []) {
    const [top, bottom] = part.split('/');
    total += PARTS[part] ?? (bottom ? Number(top) / Number(bottom) : Number(part));
  }
  return total;
}

function timerLabel(seconds: number): string {
  const parts = [[Math.floor(seconds / 3600), 'hr'], [Math.floor(seconds / 60) % 60, 'min'], [seconds % 60, 'sec']];
  return parts.filter(([count]) => count).map((part) => part.join(' ')).join(' ');
}

/** The times a step names, in order, at most four. A range gives its shorter time, as a prompt to check. */
export function stepTimers(written: string): CookTimer[] {
  // Pages write some fractions and ranges with signs of their own.
  const text = written.replace(/⁄/g, '/').replace(/[‐‑−]/g, '-');
  const found: { seconds: number; unit: number; end: number }[] = [];
  for (const match of text.matchAll(DURATION)) {
    const [whole, figure, word] = match;
    const count = amount(figure);
    // "a 5 minute steak" describes a thing; a time to wait is "5 minutes".
    if (count > 1 && /^(hour|minute|second)$/i.test(word)) continue;
    const unit = /^h/i.test(word) ? 3600 : /^m/i.test(word) ? 60 : 1;
    const seconds = Math.round(count * unit);
    const end = match.index + whole.length;
    const last = found[found.length - 1];
    const follows = last && unit < last.unit && /^\s{0,3}(?:,|and|&)?\s{0,3}$/i.test(text.slice(last.end, match.index));
    // "30 m" alone is a length.
    if (word === 'm' && !follows) continue;
    // "1 hour and 30 minutes" is one time.
    if (follows) {
      Object.assign(last, { seconds: last.seconds + seconds, unit, end });
    } else found.push({ seconds, unit, end });
  }
  const times = new Set(found.map((time) => time.seconds).filter((seconds) => seconds > 0 && seconds <= 86_400));
  return [...times].slice(0, 4).map((seconds) => ({ seconds, label: timerLabel(seconds) }));
}
