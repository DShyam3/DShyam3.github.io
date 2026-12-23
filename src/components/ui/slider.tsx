import * as React from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";

import { cn } from "@/lib/utils";

/**
 * Jelly Slider (Design Bookmark Jelly Slider feel): shared Radix Slider with a tactile
 * thumb scale + rising value bubble while dragging (`420/22` spring feel), automatically
 * upgrading every slider across *A Year in Hours* and Finance calculators.
 */
const Slider = React.forwardRef<
  React.ElementRef<typeof SliderPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root> & {
    /** Optional formatter for the floating drag bubble (defaults to `aria-valuetext` or numeric value). */
    formatBubble?: (value: number) => string;
  }
>(({ className, "aria-label": ariaLabel, "aria-valuetext": ariaValueText, formatBubble, value, defaultValue, ...props }, ref) => {
  const [dragging, setDragging] = React.useState(false);
  const currentNum = Array.isArray(value)
    ? value[0]
    : Array.isArray(defaultValue)
      ? defaultValue[0]
      : undefined;
  const bubbleText =
    currentNum !== undefined && formatBubble
      ? formatBubble(currentNum)
      : ariaValueText ?? (currentNum !== undefined ? String(currentNum) : "");

  const { min = 0, max = 100 } = props;
  // Over the thumb in the middle, and leaning in towards either end, or a long value hangs off the side of a phone.
  const lean = currentNum === undefined || max <= min ? 50 : ((currentNum - min) / (max - min)) * 100;

  return (
    // Radix names the thumb, not the root, so the label and spoken value go
    // where a screen reader will find them: on the element with role="slider".
    <SliderPrimitive.Root
      ref={ref}
      value={value}
      defaultValue={defaultValue}
      onPointerDown={(e) => {
        setDragging(true);
        props.onPointerDown?.(e);
      }}
      onPointerUp={(e) => {
        setDragging(false);
        props.onPointerUp?.(e);
      }}
      onPointerCancel={(e) => {
        setDragging(false);
        props.onPointerCancel?.(e);
      }}
      onBlur={(e) => {
        setDragging(false);
        props.onBlur?.(e);
      }}
      className={cn("relative flex w-full touch-none select-none items-center", className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-2 w-full grow overflow-hidden rounded-full bg-secondary">
        <SliderPrimitive.Range className="absolute h-full bg-primary" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb
        aria-label={ariaLabel}
        aria-valuetext={ariaValueText}
        className={cn(
          "relative block h-5 w-5 rounded-full border-2 border-primary bg-background ring-offset-background transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
          dragging && "scale-110",
        )}
      >
        {bubbleText && (
          <span
            aria-hidden="true"
            style={{ "--lean": `${-lean}%` } as React.CSSProperties}
            className={cn(
              "pointer-events-none absolute -top-9 left-1/2 translate-x-[--lean] whitespace-nowrap rounded-full bg-primary px-2 min-h-6 flex items-center font-mono text-xs font-semibold tabular-nums text-primary-foreground shadow-md transition-all duration-150",
              dragging ? "opacity-100 scale-100 translate-y-0" : "opacity-0 scale-75 translate-y-2",
            )}
          >
            {bubbleText}
          </span>
        )}
      </SliderPrimitive.Thumb>
    </SliderPrimitive.Root>
  );
});
Slider.displayName = SliderPrimitive.Root.displayName;

export { Slider };
