import { FunctionsHttpError } from '@supabase/supabase-js';

/**
 * The status and JSON body of a non-2xx edge function response. invoke()
 * reports one as a FunctionsHttpError whose `context` is the raw Response,
 * so the server's own message has to be read out of it.
 */
export async function readFunctionError(
  error: unknown,
): Promise<{ status?: number; error?: string; retry_after?: number }> {
  if (!(error instanceof FunctionsHttpError)) return {};
  const response = error.context as Response;
  try {
    const body = (await response.json()) as { error?: string; retry_after?: number };
    return { status: response.status, ...body };
  } catch {
    return { status: response.status };
  }
}
