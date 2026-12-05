import { Check, Tv } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { PlatformLogo } from './PlatformLogo';
import {
  FREE_UK_PLATFORMS,
  PAID_SUBSCRIPTION_PLATFORMS,
  type TrackedPlatform,
} from '../subscriptions';

interface ServicesPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subscribedPlatforms: ReadonlySet<string> | null;
  onToggle: (platform: TrackedPlatform) => void | Promise<void>;
}

function ServiceGrid({
  title,
  platforms,
  subscribed,
  onToggle,
}: {
  title: string;
  platforms: readonly TrackedPlatform[];
  subscribed: ReadonlySet<string> | null;
  onToggle: (platform: TrackedPlatform) => void | Promise<void>;
}) {
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {title}
      </p>
      <div className="grid grid-cols-2 gap-1.5">
        {platforms.map((platform) => {
          const active = subscribed?.has(platform) ?? false;
          return (
            <button
              key={platform}
              type="button"
              aria-pressed={active}
              aria-label={`${platform}${active ? ', subscribed' : ', not subscribed'}`}
              onClick={() => void onToggle(platform)}
              className={cn(
                't-press flex min-h-11 items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
                active
                  ? 'border-primary/40 bg-primary/10 text-foreground'
                  : 'border-border/60 bg-background text-muted-foreground hover:bg-accent/50',
              )}
            >
              <span className={cn('inline-flex items-center min-w-0', !active && 'opacity-65')}>
                <PlatformLogo platform={platform} size={15} maxWidth={78} />
                <span className="sr-only">{platform}</span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-transparent',
                )}
              >
                {active && <Check className="h-2.5 w-2.5 stroke-[3]" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ServicesPopover({
  open,
  onOpenChange,
  subscribedPlatforms,
  onToggle,
}: ServicesPopoverProps) {
  const activeCount = subscribedPlatforms?.size ?? 0;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className="h-11 gap-2 px-3"
          aria-label={activeCount > 0 ? `My services (${activeCount} active)` : 'My services'}
        >
          <Tv className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">
            Services{activeCount > 0 ? ` (${activeCount})` : ''}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={12}
        className="w-80 max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain space-y-4"
        style={{ maxHeight: 'min(520px, var(--radix-popover-content-available-height))' }}
        aria-label="My streaming services"
      >
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-medium">My services</h3>
            {activeCount > 0 && (
              <span className="text-xs text-muted-foreground">
                {activeCount} active
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {activeCount === 0
              ? 'Pick the services you have to highlight what you can stream vs watch online.'
              : 'Titles only on unchecked services show as Watch online while keeping their provider.'}
          </p>
        </div>

        <ServiceGrid
          title="Subscriptions"
          platforms={PAID_SUBSCRIPTION_PLATFORMS}
          subscribed={subscribedPlatforms}
          onToggle={onToggle}
        />

        <ServiceGrid
          title="Free UK TV"
          platforms={FREE_UK_PLATFORMS}
          subscribed={subscribedPlatforms}
          onToggle={onToggle}
        />
      </PopoverContent>
    </Popover>
  );
}
