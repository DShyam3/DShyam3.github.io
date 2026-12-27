import { useTheme } from 'next-themes';
import { Toaster as Sonner, toast } from 'sonner';

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * Single site-wide Sonner toaster styled for Sovereign Folio.
 * Both `import { toast } from 'sonner'` and `useToast()` route here.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme = 'dark' } = useTheme();

  return (
    // An open panel switches off everything outside it, and closes when that is pressed. Messages are exempt from both.
    <div onPointerDown={(event) => event.stopPropagation()} onFocus={(event) => event.stopPropagation()}>
      <Sonner
        theme={(resolvedTheme === 'light' ? 'light' : 'dark') as ToasterProps['theme']}
        className="toaster group font-mono"
        position="bottom-right"
        visibleToasts={4}
        gap={8}
        closeButton
        toastOptions={{
          classNames: {
            toast:
              'group toast data-[visible=true]:!pointer-events-auto !pr-12 !rounded-2xl !border !border-border/80 !bg-popover/95 !text-popover-foreground !shadow-xl backdrop-blur-md font-mono',
            title: '!text-xs !font-semibold !text-foreground',
            description: '!text-xs !text-muted-foreground',
            actionButton:
              '!rounded-full !bg-primary !px-3 !py-1 !text-xs !font-medium !text-primary-foreground',
            cancelButton:
              '!rounded-full !bg-muted !px-3 !py-1 !text-xs !text-muted-foreground',
            closeButton:
              // In the corner, inside: hung outside, a finger-sized one covers the first letter.
              '!left-auto !right-0 !top-0 !size-11 !transform-none !border-0 !bg-transparent !text-muted-foreground hover:!text-foreground',
            error: '!border-destructive/60',
            success: '!border-[hsl(var(--positive)/0.6)]',
          },
        }}
        {...props}
      />
    </div>
  );
};

export { Toaster, toast };
