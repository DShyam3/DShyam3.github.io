/**
 * Asks until there is an answer, waiting between tries. Null when every try failed, or once `wanted` says
 * the answer no longer matters. `failed` hears about each try that did.
 */
export async function askAgain<T>(
  ask: () => PromiseLike<{ data: T; error: { message: string } | null }>,
  waits: readonly number[],
  wanted: () => boolean,
  failed: (message: string) => void,
): Promise<{ data: T } | null> {
  for (let tried = 0; ; tried++) {
    const { data, error } = await ask();
    if (!error) return { data };
    failed(error.message);
    if (tried === waits.length || !wanted()) return null;
    await new Promise((resolve) => setTimeout(resolve, waits[tried]));
    if (!wanted()) return null;
  }
}
