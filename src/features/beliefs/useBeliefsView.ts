import { useChoice } from '@/hooks/useChoice';

/** Whose page the owner is looking at: their own, or a visitor's. */
export const useBeliefsView = () => useChoice('view', ['mine', 'visitor'], 'mine');
