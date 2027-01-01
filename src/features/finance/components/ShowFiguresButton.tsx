import { Eye, EyeOff } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useGlobalFiguresHidden } from '../useHiddenFigures';

/** A sheet or dialog that asks for figures to be checked needs its own toggle; the page's sits behind the modal. */
export function ShowFiguresButton({ shown, onToggle, className }: { shown: boolean; onToggle: () => void; className?: string }) {
  if (!useGlobalFiguresHidden()) return null;
  const Icon = shown ? EyeOff : Eye;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onToggle}
      className={cn('shrink-0 gap-2 px-3 text-muted-foreground hover:text-foreground', className)}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      {shown ? 'Hide figures' : 'Show figures'}
    </Button>
  );
}
