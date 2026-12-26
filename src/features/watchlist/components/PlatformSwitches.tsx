import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { allButMine, NO_SERVICE, PLATFORM_SWITCHES } from '../subscriptions';
import { hasPlatformLogo, PlatformLogo } from './PlatformLogo';

/**
 * Which streaming services to show, each its own switch and all on to begin
 * with. `off` is what is turned off; the last one on stays on.
 */
export function PlatformSwitches({ off, onChange, counts, subscribed }: {
  off: ReadonlySet<string>;
  onChange: (off: ReadonlySet<string>) => void;
  counts: Record<string, number>;
  subscribed?: ReadonlySet<string> | null;
}) {
  // A service with nothing on this shelf is left out: on or off, it changes nothing here.
  const shown = PLATFORM_SWITCHES.filter((platform) => counts[platform] > 0);
  const on = shown.filter((platform) => !off.has(platform));
  const mine = subscribed && subscribed.size > 0 ? allButMine(subscribed) : null;
  const onlyMine = mine !== null && mine.size === off.size && [...mine].every((platform) => off.has(platform));

  const toggle = (platform: string) => {
    const next = new Set(off);
    if (!next.delete(platform)) next.add(platform);
    onChange(next);
  };

  // One service, and it is on: nothing to choose.
  if (shown.length === 0 || (shown.length === 1 && on.length === 1)) return null;
  return (
    <div role="group" aria-label="Platforms" className="space-y-1">
      {mine && (
        <Button
          variant={onlyMine ? 'secondary' : 'outline'}
          aria-pressed={onlyMine}
          onClick={() => onChange(onlyMine ? new Set() : mine)}
          className="mb-1 h-11 w-full text-sm"
        >
          {onlyMine && <Check className="h-4 w-4" aria-hidden="true" />}
          My services
        </Button>
      )}
      {shown.map((platform) => {
        const active = !off.has(platform);
        const last = active && on.length === 1;
        const name = platform === NO_SERVICE ? 'No service' : platform;
        return (
          <div key={platform} className="flex items-center gap-1">
            <button
              type="button"
              role="switch"
              aria-checked={active}
              aria-disabled={last || undefined}
              aria-label={name}
              onClick={() => { if (!last) toggle(platform); }}
              className={cn(
                'flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 text-left text-sm transition-colors',
                '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                last && 'cursor-not-allowed',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                  active ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/60',
                  last && 'opacity-50',
                )}
              >
                {active && <Check className="h-3 w-3 stroke-[3]" />}
              </span>
              {hasPlatformLogo(platform)
                ? <PlatformLogo platform={platform} size={16} maxWidth={90} muted={!active} />
                : <span className={cn(!active && 'text-muted-foreground')}>{name}</span>}
            </button>
            <button
              type="button"
              aria-label={`Only ${name}`}
              aria-pressed={active && off.size === PLATFORM_SWITCHES.length - 1}
              onClick={() => onChange(new Set(PLATFORM_SWITCHES.filter((other) => other !== platform)))}
              className="min-h-11 min-w-11 shrink-0 rounded-lg px-2 text-xs text-muted-foreground transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:font-medium aria-pressed:text-foreground"
            >
              Only
            </button>
          </div>
        );
      })}
    </div>
  );
}
