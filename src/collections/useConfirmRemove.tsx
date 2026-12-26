import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';

/** Asks before a record is deleted, on its card and where it is open. */
export function useConfirmRemove(name: string, remove?: () => unknown) {
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const confirmRemove = remove
    ? () =>
        askDelete({
          name,
          onConfirm: async () => {
            try {
              await remove();
            } catch {
              // The mutation reports the failure. An open record stays open for a retry.
            }
          },
        })
    : undefined;
  return { confirmRemove, deleteDialog };
}
