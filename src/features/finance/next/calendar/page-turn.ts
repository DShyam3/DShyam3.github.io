/**
 * Turns the page of a wall calendar hung on rings. The page is cut into its rows, each hinged on the one
 * above, and the lowest lifts first, so it curls rather than swinging like a door. Drawn on copies, so the
 * new month is there to press from the start.
 */
const MS = 620;
/** Past upright and down behind the rings, edge on. */
const FAR = 270;
/** How long after the last row the first one follows, as a share of the whole. */
const LAG = 0.42;
const STEPS = 24;

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const strips = (page: HTMLElement) => [...page.querySelectorAll<HTMLElement>('[data-strip]')];
const ease = (x: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2;
/** How far a row has turned from flat, 0 to 1 through the whole turn. */
const angle = (row: number, rows: number, at: number) => FAR * ease((at - ((rows - 1 - row) / Math.max(1, rows - 1)) * LAG) / (1 - LAG));

/** Paper facing the reader is lit, and edge on it is in shadow. */
const shade = (row: number, rows: number, at: number) => 0.2 * Math.abs(Math.sin((angle(row, rows, at) * Math.PI) / 180));
/** The shadow on the crease over a row, halfway between the rows it joins, so the shading runs on from one to the next. */
const crease = (row: number, rows: number, at: number) => (shade(Math.max(0, row - 1), rows, at) + shade(Math.min(rows - 1, row), rows, at)) / 2;

/** A copy that nothing can press, focus or hear. */
export function copyPage(page: HTMLElement): HTMLElement {
  const copy = page.cloneNode(true) as HTMLElement;
  copy.style.position = 'absolute';
  copy.style.inset = '0';
  // Keeps its raised logos under whatever turns over it.
  copy.style.isolation = 'isolate';
  return copy;
}

const box = (className: string) => Object.assign(document.createElement('div'), { className });

/** `stage` lies over the page. `was` is a copy of it from before the month changed; `now` is the page itself. */
export function turnPage(stage: HTMLElement, was: HTMLElement, now: HTMLElement, forward: boolean) {
  if (still() || typeof stage.animate !== 'function') return;
  const heights = strips(now).map(strip => strip.offsetHeight);
  const moving = strips(forward ? was : copyPage(now));
  if (moving.length !== heights.length || moving.length === 0) return;

  const scene = box('absolute inset-0');
  scene.style.perspective = '5000px';
  scene.style.perspectiveOrigin = '50% 30%';
  // Going back, the old month stays put until the earlier page has fallen over it.
  if (!forward) scene.append(was);

  const through = Array.from({ length: STEPS + 1 }, (_, i) => (forward ? i : STEPS - i) / STEPS);
  let hinge: HTMLElement = scene;
  const runs = moving.map((strip, row) => {
    const part = box('absolute inset-x-0');
    Object.assign(part.style, { top: `${row === 0 ? 0 : heights[row - 1]}px`, height: `${heights[row]}px`, transformStyle: 'preserve-3d', transformOrigin: '50% 0' });
    Object.assign(strip.style, { position: 'absolute', inset: '0', backfaceVisibility: 'hidden' });
    const back = box('absolute inset-x-0 -bottom-px top-0 bg-card dark:bg-muted');
    Object.assign(back.style, { transform: 'rotateX(180deg)', backfaceVisibility: 'hidden' });
    const over = [strip, back].flatMap((face, side) => ['bg-gradient-to-b', 'bg-gradient-to-t'].map((way, end) => {
      const dark = box(`absolute inset-0 from-black to-transparent ${way}`);
      face.append(dark);
      // The back is upside down, so its top is the row's bottom.
      return { dark, edge: row + (side === end ? 0 : 1) };
    }));
    part.append(strip, back);
    hinge.append(part);
    hinge = part;
    const rows = moving.length;
    const turns = through.map(at => ({ transform: `rotateX(${(angle(row, rows, at) - (row === 0 ? 0 : angle(row - 1, rows, at))).toFixed(2)}deg)` }));
    return () => {
      for (const { dark, edge } of over) dark.animate(through.map(at => ({ opacity: crease(edge, rows, at).toFixed(3) })), { duration: MS, fill: 'forwards' });
      return part.animate(turns, { duration: MS, fill: 'forwards' });
    };
  });
  stage.append(scene);
  const [first] = runs.map(run => run());
  first!.onfinish = first!.oncancel = () => scene.remove();
}
