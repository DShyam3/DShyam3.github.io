// The nightly job reads ISBNs too, and a function can only be deployed with what is in supabase/functions.
export { looksLikeIsbn, toIsbn13 } from '../../../supabase/functions/_shared/isbn';
