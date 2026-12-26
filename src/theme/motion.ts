import type { Transition } from 'framer-motion';

/**
 * Shared motion tokens aligned with `src/theme/motion.css`,
 * Emil Kowalski's animation decision framework, and transitions.dev.
 */
export const EASE_OUT_STRONG: [number, number, number, number] = [0.23, 1, 0.32, 1];

/**
 * Crisp, low-bounce spring for sliding tab/pill indicators (`layoutId`).
 * Keeps bounce minimal so professional dashboards feel immediate, not rubbery.
 */
export const SPRING_PILL: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.8,
};
