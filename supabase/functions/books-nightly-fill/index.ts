import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8'
import { createUsageBatcher } from '../_shared/api-usage.ts'
import { requireAdmin } from '../_shared/require-admin.ts'
import { selectAllPages } from '../_shared/select-all-pages.ts'
import { isServiceRoleRequest } from '../_shared/service-role.ts'
import { corsOriginHeader } from '../_shared/site-origins.ts'
import { Stop, Unavailable, type Get } from './catalogue.ts'
import { run, unused, type Book, type Lookup, type Store } from './run.ts'

// Fills in what a book is missing -- cover, pages, ISBN, blurb -- and keeps a
// copy of every cover in the book-covers bucket. Run by pg_cron (migration
// 20261227190000_books_nightly_fill.sql) with the service role; the owner may
// also call it.
//
// SSRF: the hosts are fixed in catalogue.ts. A cover's address is typed by the
// owner, and is fetched only if its host is one of them, as is every redirect.
// Nothing in the request body is read.

const BUCKET = 'book-covers'
const JOB = 'books-nightly-fill'
/** Open Library asks for no more than one request a second from a caller it does not know. */
const SPACING_MS = 1100
const COVER_SPACING_MS = 250
const PER_REQUEST_MS = 8_000
/** Nothing is asked for after this, a book half done included: the platform stops a function at 150 s, with nothing written down. */
const DEADLINE_MS = 115_000

serve(async (req) => {
  const corsHeaders = {
    ...corsOriginHeader(req),
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  const deadline = Date.now() + DEADLINE_MS
  let usage = createUsageBatcher('edge')
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    if (!supabaseUrl || !serviceRoleKey || !anonKey) throw new Error('Supabase environment is not configured')

    const authHeader = req.headers.get('Authorization')
    if (isServiceRoleRequest(authHeader, serviceRoleKey)) usage = createUsageBatcher('cron')
    else {
      if (!authHeader) return json({ error: 'Unauthorized' }, 401)
      const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
      const denial = await requireAdmin(userClient)
      if (denial) return json({ error: denial.error }, denial.status)
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } })
    // One run at a time: a run is over well within this.
    const { data: overLimit, error: limitError } = await admin.rpc('check_rate_limit', { p_key: JOB, p_limit: 1, p_window_seconds: 300 })
    if (limitError) throw limitError
    // The limit counts in fixed five minutes, so two runs can stand either side of a mark.
    const { data: running, error: runningError } = await admin.from('job_runs').select('id')
      .eq('job', JOB).is('finished_at', null).gte('started_at', new Date(Date.now() - 150_000).toISOString()).limit(1)
    if (runningError) throw runningError
    if (overLimit === true || running.length) return json({ error: 'Too many requests', retry_after: 300 }, 429)

    const [books, lookups] = await Promise.all([
      selectAllPages<Book>(
        (from, to) => admin.from('books').select('id, title, author, cover_url, cover_path, page_count, isbn, description', { count: 'exact' }).order('id').range(from, to),
        (row) => row.id,
      ),
      selectAllPages<Lookup>(
        (from, to) => admin.from('book_lookups').select('book_id, title, author, looked_up_at, no_copy_of, no_copy_at, failed_at', { count: 'exact' }).order('book_id').range(from, to),
        (row) => row.book_id,
      ),
    ])
    if (books.error) throw books.error
    if (lookups.error) throw lookups.error

    let last = 0
    const get: Get = async (url, headers) => {
      const { hostname, pathname } = new URL(url)
      const spacing = hostname === 'openlibrary.org' ? SPACING_MS : COVER_SPACING_MS
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, last + spacing - Date.now())))
      last = Date.now()
      if (last >= deadline) throw new Stop()
      const call = hostname === 'openlibrary.org'
        ? { provider: 'open_library', endpoint: pathname.replace(/OL\d+[MW]/, ':id').replace(/\d{13}/, ':isbn') }
        : { provider: 'open_library_covers', endpoint: 'cover' }
      try {
        const response = await fetch(url, {
          redirect: 'manual',
          signal: AbortSignal.timeout(Math.min(PER_REQUEST_MS, deadline - last)),
          headers: { 'User-Agent': 'PersonalLibrary/1.0 (nightly, one request a second)', ...headers },
        })
        usage.record({ ...call, statusCode: response.status, durationMs: Date.now() - last })
        return response
      } catch {
        usage.record({ ...call, statusCode: null, outcome: 'error', durationMs: Date.now() - last })
        throw new Unavailable()
      }
    }

    const files = admin.storage.from(BUCKET)
    const store: Store = {
      async upload(path, { bytes, type }) {
        // A name is never used twice, so a browser may keep the file for good.
        const { error } = await files.upload(path, bytes, { contentType: type, upsert: false, cacheControl: '31536000' })
        if (error) throw error
      },
      async remove(path) {
        const { error } = await files.remove([path])
        if (error) console.warn('books-nightly-fill: could not remove an unused cover:', error.message)
      },
      async fill(book, facts) {
        const { data, error } = await admin.rpc('fill_book', {
          p_book: book.id, p_title: book.title, p_author: book.author,
          p_cover_url: facts.cover_url ?? null, p_cover_path: facts.cover_path ?? null, p_copy_of: facts.copy_of ?? null,
          p_page_count: facts.page_count ?? null, p_isbn: facts.isbn ?? null, p_description: facts.description ?? null,
        })
        if (error) throw error
        return data ?? []
      },
      async remember(book, learnt) {
        // The title goes with the lookup alone: beside a failed copy it would say the new title had been asked for.
        const { error } = await admin.from('book_lookups')
          .upsert({ book_id: book.id, ...(learnt.looked_up_at && { title: book.title, author: book.author }), ...learnt }, { onConflict: 'book_id' })
        // A book deleted meanwhile fails its foreign key: nothing to remember.
        if (error && error.code !== '23503') throw error
      },
    }

    let runId: number | undefined
    const result = await run(books.data ?? [], lookups.data ?? [], {
      store,
      get,
      started: async (total) => {
        const { data, error } = await admin.from('job_runs').insert({ job: JOB, total }).select('id').single()
        if (error) throw error
        runId = data.id
      },
    })

    const { error: recordError } = await admin.from('job_runs')
      .update({ finished_at: new Date().toISOString(), done: result.done, filled: result.filled, failed: result.failed })
      .eq('id', runId)
    if (recordError) throw recordError

    // Copies whose book was deleted, or given another cover. The books are read after the files, and whole, or nothing goes.
    const { data: kept, error: listError } = await files.list('', { limit: 1000 })
    if (listError) console.warn('books-nightly-fill: could not list the covers:', listError.message)
    else {
      const named = await selectAllPages<{ id: string; cover_path: string | null }>(
        (from, to) => admin.from('books').select('id, cover_path', { count: 'exact' }).order('id').range(from, to),
        (row) => row.id,
      )
      const names = named.error || !named.data?.length ? [] : unused(kept, new Set(named.data.flatMap(({ cover_path }) => cover_path ?? [])), Date.now())
      if (names.length) await Promise.all(names.map(store.remove))
    }

    return json(result)
  } catch (error) {
    // Generic on the wire, detail in the function logs.
    console.error('books-nightly-fill failed:', error instanceof Error ? error.message : (error as { message?: string })?.message)
    return json({ error: 'Something went wrong' }, 500)
  } finally {
    await usage.flush()
  }
})
