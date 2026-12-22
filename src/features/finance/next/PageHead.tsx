import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface HeadSlots {
  subtitle: HTMLElement | null;
  actions: HTMLElement | null;
}

/** The section's own header, which the open page fills in. */
export const HeadSlotsContext = createContext<HeadSlots>({ subtitle: null, actions: null });

/** The open page's line under the section title, and its buttons beside it. */
export function PageHead({ subtitle, children }: { subtitle: ReactNode; children?: ReactNode }) {
  const slots = useContext(HeadSlotsContext);
  return (
    <>
      {slots.subtitle && createPortal(subtitle, slots.subtitle)}
      {slots.actions && children && createPortal(children, slots.actions)}
    </>
  );
}
