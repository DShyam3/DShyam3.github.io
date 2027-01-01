import { useRef } from 'react';
import { Eye, EyeOff } from '@/components/ui/icons';
import { ActionButton } from '@/components/shared/ActionButton';
import { useBeliefsView } from './useBeliefsView';
import { useFocusPageAfter } from './useFocusPageAfter';

/** The owner's way to the page as a visitor sees it, and back. */
export function ViewSwitch() {
  const [view, setView] = useBeliefsView();
  // Each view draws its own button, so a press takes away the one pressed.
  const pressed = useRef(false);
  useFocusPageAfter(pressed);
  const visitor = view === 'visitor';
  return (
    <ActionButton
      icon={visitor ? EyeOff : Eye}
      label={visitor ? 'Exit visitor view' : 'Visitor view'}
      // Beside Add and Look again there is room for the eye alone on a phone.
      labelClassName={visitor ? undefined : 'hidden sm:inline-flex'}
      aria-label={visitor ? 'Exit visitor view' : 'Visitor view'}
      onClick={() => {
        pressed.current = true;
        setView(visitor ? 'mine' : 'visitor');
      }}
    />
  );
}
