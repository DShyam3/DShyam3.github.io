import { useEffect, useRef, useState } from 'react';
import { ChefHat } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { cookSteps, stepTimers, type CookTimer } from './cook-steps';

interface RunningTimer extends CookTimer {
  step: number;
  end: number;
  rung: boolean;
}

/** One recipe's cooking for this visit. Nothing is saved. */
interface Session {
  step: number;
  /** Ingredients by their words, so a recipe edited in between keeps the right ones. */
  ticked: Set<string>;
  open: boolean;
  timers: RunningTimer[];
  mounted: number;
  leftAt: number;
}

const sessions = new Map<string, Session>();

function sessionFor(id: string): Session {
  let session = sessions.get(id);
  if (!session) {
    session = { step: 0, ticked: new Set(), open: false, timers: [], mounted: 0, leftAt: 0 };
    sessions.set(id, session);
  }
  return session;
}

let audio: AudioContext | undefined;

/** Call inside a press: an iPhone plays nothing from a context first woken outside one. */
function wakeAudio() {
  try {
    audio ??= new AudioContext();
    audio.resume().catch(() => {});
  } catch {
    // No sound here; the message on screen still shows.
  }
}

function beep() {
  if (!audio) return;
  try {
    audio.resume().catch(() => {});
    for (const delay of [0, 0.3, 0.6]) {
      const tone = audio.createOscillator();
      tone.frequency.value = 880;
      tone.connect(audio.destination);
      tone.start(audio.currentTime + delay);
      tone.stop(audio.currentTime + delay + 0.2);
    }
  } catch {
    // As above.
  }
}

/** 90 is "1:30", 3700 is "1:01:40". */
function clock(seconds: number): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours}:${two(minutes)}` : minutes}:${two(seconds % 60)}`;
}

interface CookModeProps {
  recipe: { id: string; title: string; ingredients: string | null; instructions: string | null };
  /** The ingredients as scaled for this visit, line for line with the recipe's own. */
  scaled: { text: string; aside: string }[];
  /** Said above the steps when their amounts are not the ones chosen. */
  note: string | null;
  /** What the owner said to do next time, shown with the first step. */
  reminder: string | null;
}

/** After an ingredient: that its amount did not change with the rest, or what it is in other measures. */
export const Aside = ({ children }: { children: string }) => children && <span className="text-muted-foreground"> ({children})</span>;

/** The Cook button, and the one-step-at-a-time screen it opens. */
export function CookMode({ recipe, scaled, note, reminder }: CookModeProps) {
  const steps = cookSteps(recipe.instructions);
  // Ticks are kept by the line as written, so they stay when the servings change.
  const ingredients = (recipe.ingredients ?? '').split('\n')
    .map((line, index) => ({ line: line.trim(), text: scaled[index].text.trim(), aside: scaled[index].aside }))
    .filter(({ line }) => line)
    // The same line twice is two things to add.
    .map(({ line, text, aside }, index, all) => ({ text, aside, key: `${all.slice(0, index).filter((other) => other.line === line).length} ${line}`, line }));
  const session = sessionFor(recipe.id);
  // Turning a phone past the laptop width moves the opened recipe from drawer to
  // dialog and draws this afresh, so an open cook mode carries over. Opened again
  // later, it comes back only for a timer that is still running.
  const [resumed] = useState(() => session.open && (session.mounted > 0 || Date.now() - session.leftAt < 1000));
  const [timers, setTimers] = useState(() => session.timers.filter((timer) => resumed || timer.end > Date.now()));
  const [open, setOpen] = useState(resumed || timers.length > 0);
  const [step, setStep] = useState(session.step);
  const [ticked, setTicked] = useState(session.ticked);
  const [showIngredients, setShowIngredients] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [maySleep, setMaySleep] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const stepRef = useRef<HTMLDivElement>(null);
  const leaving = useRef<number>();
  const { askDelete, deleteDialog } = useDeleteConfirm();

  const at = Math.max(0, Math.min(step, steps.length - 1));
  const current = steps[at];
  const running = timers.filter((timer) => timer.end > now);
  const finished = timers.filter((timer) => timer.end <= now);
  const waiting = running.length > 0;

  useEffect(() => {
    Object.assign(session, { step, ticked, open, timers });
  }, [session, step, ticked, open, timers]);

  useEffect(() => {
    session.mounted += 1;
    return () => {
      session.mounted -= 1;
      session.leftAt = Date.now();
      window.clearTimeout(leaving.current);
    };
  }, [session]);

  // Time left comes from the end time, so a tab that was paused is right again.
  useEffect(() => {
    if (!waiting) return;
    const tick = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(tick);
  }, [waiting]);

  useEffect(() => {
    const due = timers.filter((timer) => timer.end <= now && !timer.rung);
    if (!due.length) return;
    for (const timer of due) timer.rung = true;
    beep();
  }, [timers, now]);

  // The browser drops the lock whenever the page is hidden.
  useEffect(() => {
    if (!open) return;
    let lock: WakeLockSentinel | undefined;
    let left = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (left) await next.release();
        else {
          lock = next;
          setMaySleep(false);
        }
      } catch {
        setMaySleep(true);
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', ask);
      lock?.release().catch(() => {});
    };
  }, [open]);

  if (!steps.length) return null;

  const close = () => {
    setOpen(false);
    setTimers([]);
    setShowIngredients(false);
  };

  const requestClose = (after = close) => {
    if (!timers.some((timer) => timer.end > Date.now())) return after();
    // Something that stays, for focus to come back to: a pressed Start button has gone.
    stepRef.current?.focus({ preventScroll: true });
    askDelete({
      title: 'A timer is still running. Stop cooking?',
      description: '',
      confirmLabel: 'Stop',
      cancelLabel: 'Keep cooking',
      onConfirm: after,
    });
  };

  /** Cooked: next time starts from the top. */
  const finish = () => {
    close();
    setStep(0);
    setTicked(new Set());
  };

  // Waits a moment, so the second tap of a double tap lands here and not on the recipe behind.
  const done = () => {
    window.clearTimeout(leaving.current);
    leaving.current = window.setTimeout(() => requestClose(finish), 400);
  };

  const move = (by: number) => {
    setShowIngredients(false);
    setStep(Math.max(0, Math.min(at + by, steps.length - 1)));
    stepRef.current?.scrollTo(0, 0);
  };

  const start = (timer: CookTimer) => {
    wakeAudio();
    const from = Date.now();
    setNow(from);
    setTimers([
      ...timers.filter((other) => other.step !== at || other.seconds !== timer.seconds),
      { ...timer, step: at, end: from + timer.seconds * 1000, rung: false },
    ]);
  };

  const stop = (timer: RunningTimer) => setTimers(timers.filter((other) => other !== timer));

  const tick = (key: string) => {
    const next = new Set(ticked);
    if (!next.delete(key)) next.add(key);
    setTicked(next);
  };

  const unstarted = stepTimers(current.text).filter(
    (timer) => !running.some((other) => other.step === at && other.seconds === timer.seconds),
  );

  return (
    <>
      <Button
        ref={opener}
        onClick={() => {
          setNow(Date.now());
          setOpen(true);
        }}
      >
        <ChefHat />
        Cook
      </Button>

      <Dialog open={open} onOpenChange={(next) => !next && requestClose()}>
        <DialogContent
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            stepRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus({ preventScroll: true });
          }}
          onInteractOutside={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') move(-1);
            if (event.key === 'ArrowRight') move(1);
          }}
          // The whole screen, with no movement in or out. `!` beats the shared dialog's own frame.
          className="!left-0 !top-0 !h-[100dvh] !max-h-[100dvh] !w-screen !max-w-none !translate-x-0 !translate-y-0 !animate-none !rounded-none !border-0 !shadow-none !pb-[env(safe-area-inset-bottom)] !pl-[env(safe-area-inset-left)] !pr-[env(safe-area-inset-right)] !pt-[env(safe-area-inset-top)] [&>.dialog-body]:!flex [&>.dialog-body]:flex-col [&>button]:!right-[calc(env(safe-area-inset-right)+0.5rem)] [&>button]:!top-[calc(env(safe-area-inset-top)+0.5rem)]"
        >
          <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-4 p-4">
            {/* Room on the right for the dialog's own close button. */}
            <div className="flex min-h-11 items-center gap-2 pr-12">
              <div className="min-w-0 flex-1 space-y-1">
                <DialogTitle className="truncate text-sm leading-normal text-muted-foreground">{recipe.title}</DialogTitle>
                <p className="text-sm font-medium tabular-nums">Step {at + 1} of {steps.length}</p>
              </div>
              {ingredients.length > 0 && (
                <Button
                  variant={showIngredients ? 'default' : 'outline'}
                  aria-pressed={showIngredients}
                  onClick={() => setShowIngredients(!showIngredients)}
                >
                  Ingredients
                </Button>
              )}
            </div>

            {showIngredients && (
              <ul className="min-h-24 flex-1 overflow-y-auto" aria-label="Ingredients">
                {ingredients.map(({ text, aside, key }) => (
                  <li key={key}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-4 py-2 text-lg">
                      <Checkbox checked={ticked.has(key)} onCheckedChange={() => tick(key)} />
                      <span className={ticked.has(key) ? 'min-w-0 text-muted-foreground line-through [overflow-wrap:anywhere]' : 'min-w-0 [overflow-wrap:anywhere]'}>
                        {text}<Aside>{aside}</Aside>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {/* Kept in the page while hidden, so it can take focus and announce a new step. */}
            <div
              ref={stepRef}
              tabIndex={-1}
              aria-live="polite"
              aria-atomic="true"
              hidden={showIngredients}
              className="min-h-24 flex-1 overflow-y-auto [overflow-wrap:anywhere]"
            >
              <span className="sr-only">Step {at + 1} of {steps.length}.</span>
              {note && /\d/.test(current.text) && <p className="pb-2 text-sm text-muted-foreground">{note}</p>}
              {at === 0 && reminder && <p className="whitespace-pre-wrap pb-4 text-base">Next time: {reminder}</p>}
              {current.heading && <p className="pb-2 text-base font-medium text-muted-foreground">{current.heading}</p>}
              <p className="whitespace-pre-line text-2xl leading-relaxed sm:text-3xl sm:leading-relaxed">{current.text}</p>
            </div>

            {unstarted.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {unstarted.map((timer) => (
                  <Button key={timer.seconds} variant="secondary" onClick={() => start(timer)}>
                    Start {timer.label}
                  </Button>
                ))}
              </div>
            )}

            {running.length > 0 && (
              <ul className="space-y-2" aria-label="Running timers">
                {running.map((timer) => (
                  <li key={`${timer.step}-${timer.seconds}`} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 text-sm text-muted-foreground">Step {timer.step + 1} · {timer.label}</span>
                    <span className="text-xl font-medium tabular-nums">{clock(Math.ceil((timer.end - now) / 1000))}</span>
                    <Button variant="outline" onClick={() => stop(timer)}>Stop</Button>
                  </li>
                ))}
              </ul>
            )}

            {/* Always in the page, so that what arrives in it is read out. */}
            <ul className="space-y-2 empty:-mt-4" aria-live="assertive">
              {finished.map((timer) => (
                <li key={`${timer.step}-${timer.seconds}`} className="flex items-center gap-2 rounded-xl bg-seal p-2 pl-4 text-seal-foreground">
                  <span className="min-w-0 flex-1 text-base font-semibold">Time is up: step {timer.step + 1}, {timer.label}</span>
                  <Button variant="secondary" onClick={() => stop(timer)}>OK</Button>
                </li>
              ))}
            </ul>

            {maySleep && <p className="text-xs text-muted-foreground">Your screen may turn off</p>}

            <div className="grid grid-cols-2 gap-4">
              <Button variant="outline" className="h-14 text-base" disabled={at === 0} onClick={() => move(-1)}>
                Back
              </Button>
              <Button className="h-14 text-base" onClick={() => (at === steps.length - 1 ? done() : move(1))}>
                {at === steps.length - 1 ? 'Done' : 'Next'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {deleteDialog}
    </>
  );
}
