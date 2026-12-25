import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { useOpenerFocus } from "@/components/layout/useReturnFocus";
import { cn } from "@/lib/utils";
import { dismissOnRelease, ignoreOverlayPointerDown } from "./dismiss-on-release";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

/**
 * The backdrop, and the thing you tap to dismiss. See `dismissOnRelease` for
 * why it closes on release rather than press.
 */
const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, onTouchEnd, ...props }, ref) => (
  <DialogPrimitive.Close asChild>
    <DialogPrimitive.Overlay
      ref={ref}
      className={cn(
        "dialog-overlay fixed inset-0 z-50 bg-black/45 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
        className,
      )}
      {...dismissOnRelease(onTouchEnd)}
      {...props}
    />
  </DialogPrimitive.Close>
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, onPointerDownOutside, onOpenAutoFocus, onCloseAutoFocus, ...props }, ref) => {
  // Most dialogs open from state, not a DialogTrigger; see useOpenerFocus.
  const openerFocus = useOpenerFocus(onOpenAutoFocus, onCloseAutoFocus);
  return (
    <DialogPortal>
      <DialogOverlay />
      {/* The width is capped by the viewport as well as by whatever max-w the
          caller asks for. A dialog that asks for lg:max-w-5xl gets exactly
          1024px, which is exactly an iPad in portrait, so it sat edge to edge
          with no page visible either side. Phones keep a gutter too (see
          `.glass-dialog` in src/theme/responsive.css), so the corners stay
          rounded at every width, at the phone radius `.surface-card` uses. */}
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          "glass-dialog focus:outline-none max-h-[calc(100dvh-2rem)] overflow-hidden fixed left-[50%] top-[50%] z-50 grid w-full sm:w-[calc(100%-3rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 border bg-background p-4 sm:p-6 shadow-lg duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] rounded-[1.25rem] sm:rounded-3xl",
          className,
        )}
        onPointerDownOutside={ignoreOverlayPointerDown(onPointerDownOutside)}
        {...openerFocus}
        {...props}
      >
        {/* minmax(0, 1fr), not the implicit auto column: an auto column grows to
            fit its widest child, and on a phone the EDC builder's widened to
            861px inside a 343px dialog, running its header under the close
            button and off the edge. `overflow-x-hidden` because `overflow-y-auto`
            alone sets the x axis to auto too: a pixel of overflow, and a phone
            drags the whole body sideways. Wide content brings its own
            `overflow-x-auto` wrapper (the finance tables do). */}
        <div className="dialog-body app-scroll card-scroll min-h-0 overflow-y-auto overflow-x-hidden grid grid-cols-[minmax(0,1fr)] gap-4">{children}</div>
        {/* The shared top inset reserves this close target outside the body
            scroller, including when fields are scrolled to its upper edge.
            `.glass-dialog` in src/theme/responsive.css sets the inset, and the
            body (`.dialog-body`) is the only scroll region. */}
        <DialogPrimitive.Close className="absolute right-2 top-2 h-11 w-11 flex items-center justify-center rounded-full bg-background/90 opacity-75 ring-offset-background transition-[opacity,background-color] hover:opacity-100 hover:bg-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none shadow-sm">
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
});
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex min-w-0 flex-col space-y-2 text-center sm:text-left", className)} {...props} />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("flex min-w-0 flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end", className)} {...props} />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("min-w-0 [overflow-wrap:anywhere] text-lg font-semibold leading-none tracking-tight", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("min-w-0 [overflow-wrap:anywhere] text-sm text-muted-foreground", className)} {...props} />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
