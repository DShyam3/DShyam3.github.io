/** The most files one add takes. */
export const MAX_FILES = 30;

/** A failure in a few words. */
function reason(error: unknown): string {
  const message = (error as { message?: string } | null)?.message ?? '';
  if (/failed to fetch|network|load failed/i.test(message)) return 'No connection';
  return message || 'Upload failed';
}

/**
 * Uploads and saves each file in turn, never side by side. A failure does not stop the rest.
 * `uploads` remembers what reached storage, so running the failed ones again uploads nothing
 * twice and saves no row that is already there. Returns why each failed file failed.
 */
export async function addEach(
  files: readonly File[],
  uploads: WeakMap<File, string>,
  { start, upload, recorded, add, added }: {
    start: (index: number) => void;
    upload: (file: File) => Promise<string>;
    recorded: (url: string) => Promise<boolean>;
    add: (url: string) => Promise<void>;
    added: (file: File, url: string) => void;
  },
): Promise<Map<File, string>> {
  const failed = new Map<File, string>();
  for (const [index, file] of files.entries()) {
    start(index);
    let url = uploads.get(file);
    try {
      if (url === undefined) {
        url = await upload(file);
        uploads.set(file, url);
        await add(url);
      } else if (!await recorded(url)) {
        await add(url);
      }
      added(file, url);
    } catch (error) {
      console.error('Could not add a file:', error);
      failed.set(file, url === undefined ? reason(error) : 'Uploaded, not saved');
    }
  }
  return failed;
}
