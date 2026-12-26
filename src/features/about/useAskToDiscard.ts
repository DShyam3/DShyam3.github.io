import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';

/** Whether a form holds anything its record does not. A field left blank and one never set are the same. */
export const differs = (now: object, before: object | undefined) =>
  Object.entries(now).some(([key, value]) => String(value || '') !== String(before?.[key as keyof typeof before] || ''));

/** Closes a form at once when nothing was typed, and asks first when something was. */
export function useAskToDiscard(saving: boolean, changed: boolean, close: () => void) {
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const requestClose = () => {
    if (saving) return;
    if (!changed) return close();
    askDelete({
      title: 'Discard your changes?',
      description: 'What you entered has not been saved.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      onConfirm: close,
    });
  };
  return [requestClose, deleteDialog] as const;
}
