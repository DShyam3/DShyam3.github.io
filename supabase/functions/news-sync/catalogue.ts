/**
 * The model catalogue and benchmarks, shaped into rows. Pure, so the shapes
 * are tested without the network: OpenRouter's `/api/v1/models`, the
 * LMArena leaderboards as the Hugging Face dataset viewer serves them,
 * Epoch AI's Capabilities Index CSV, and a Hugging Face model's card for its
 * size and licence.
 */

export interface ModelRow {
  id: string
  name: string
  author: string
  listed_at: string | null
  context_length: number | null
  input_usd_per_mtok: number | null
  output_usd_per_mtok: number | null
  is_open_weight: boolean
  hugging_face_id: string | null
}

export interface ArenaRow {
  arena: string
  model_name: string
  organization: string | null
  license: string | null
  rating: number
  rating_lower: number | null
  rating_upper: number | null
  votes: number | null
  rank: number | null
  published_on: string | null
}

export interface HuggingFaceDetails {
  parameters_b: number | null
  license: string | null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null

const finite = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : value
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places

/** A repo id safe to put in a huggingface.co path: `owner/name`, nothing else. */
export const HF_REPO = /^[\w.-]+\/[\w.-]+$/

/** USD per token, as OpenRouter writes it, to USD per million tokens. Negative means "varies". */
function perMillion(value: unknown): number | null {
  const n = finite(value)
  return n === null || n < 0 ? null : round(n * 1_000_000, 4)
}

/**
 * One row per model. Aliases (`~google/…-latest`) and routers are dropped;
 * a variant (`…:free`, `…:batch`) is kept only when its base model is not
 * listed, so a model appears once. "Author: Model" names are split.
 */
export function modelRows(payload: unknown): ModelRow[] {
  const data = isRecord(payload) && Array.isArray(payload.data) ? payload.data : []
  const ids = new Set(data.map((m) => (isRecord(m) ? text(m.id) : null)).filter(Boolean))
  const rows: ModelRow[] = []
  for (const model of data) {
    if (!isRecord(model)) continue
    const id = text(model.id)
    if (!id || id.startsWith('~') || !id.includes('/')) continue
    const colon = id.indexOf(':')
    if (colon !== -1 && ids.has(id.slice(0, colon))) continue
    const pricing = isRecord(model.pricing) ? model.pricing : {}
    const input = perMillion(pricing.prompt)
    const output = perMillion(pricing.completion)
    const owner = id.split('/')[0]
    if (owner === 'openrouter') continue

    const fullName = (text(model.name) ?? id).replace(/\s*\((free|batch|tee)\)$/i, '')
    const split = fullName.indexOf(': ')
    const created = finite(model.created)
    const context = finite(model.context_length)
    const hf = text(model.hugging_face_id)
    rows.push({
      id,
      name: split === -1 ? fullName : fullName.slice(split + 2),
      author: split === -1 ? owner : fullName.slice(0, split),
      listed_at: created && created > 0 ? new Date(created * 1000).toISOString() : null,
      context_length: context && context > 0 ? Math.round(context) : null,
      input_usd_per_mtok: input,
      output_usd_per_mtok: output,
      is_open_weight: model.is_open_weight === true,
      hugging_face_id: hf && HF_REPO.test(hf) ? hf : null,
    })
  }
  return rows
}

/** Rows of one page of the dataset viewer's `/filter` or `/rows` answer. */
export function arenaRows(payload: unknown, arena: string): ArenaRow[] {
  const rows = isRecord(payload) && Array.isArray(payload.rows) ? payload.rows : []
  const out: ArenaRow[] = []
  for (const entry of rows) {
    const row = isRecord(entry) && isRecord(entry.row) ? entry.row : null
    if (!row) continue
    const name = text(row.model_name)
    const rating = finite(row.rating)
    if (!name || rating === null) continue
    const lower = finite(row.rating_lower)
    const upper = finite(row.rating_upper)
    const votes = finite(row.vote_count)
    const rank = finite(row.rank)
    const published = text(row.leaderboard_publish_date)
    out.push({
      arena,
      model_name: name,
      organization: text(row.organization),
      license: text(row.license),
      rating: round(rating, 2),
      rating_lower: lower === null ? null : round(lower, 2),
      rating_upper: upper === null ? null : round(upper, 2),
      votes: votes === null ? null : Math.round(votes),
      rank: rank === null ? null : Math.round(rank),
      published_on: published && /^\d{4}-\d{2}-\d{2}$/.test(published) ? published : null,
    })
  }
  return out
}

/** Minimal RFC-4180 CSV parser: handles quoted fields, escaped quotes, and CRLF. */
function parseCsv(input: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (inQuotes) {
      if (ch === '"' && input[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++
      row.push(field)
      if (row.some((cell) => cell.length > 0)) rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    if (row.some((cell) => cell.length > 0)) rows.push(row)
  }
  return rows
}

/** Maps Epoch AI's accessibility columns to a licence string compatible with `arenaIsOpen`. */
function eciLicense(group: string | null, detail: string | null): string {
  if (group?.toLowerCase() !== 'open weights') return 'Proprietary'
  const match = detail?.match(/\(([^)]+)\)/)
  if (!match) return 'Open weights'
  const label = match[1].trim()
  return label ? label.charAt(0).toUpperCase() + label.slice(1) : 'Open weights'
}

/** Epoch AI's Capabilities Index (`eci_scores.csv`), sorted by ECI score and ranked 1..N. */
export function eciRows(csvText: string): ArenaRow[] {
  const table = parseCsv(csvText)
  if (table.length < 2) return []
  const header = table[0].map((col) => col.trim().toLowerCase())
  const col = (name: string) => header.indexOf(name)
  const iDisplay = col('display name')
  const iModel = col('model')
  const iEci = col('eci')
  const iLow = col('eci_ci_low')
  const iHigh = col('eci_ci_high')
  const iDate = col('date')
  const iOrg = col('organization')
  const iGroup = col('accessibility group')
  const iAccess = col('model accessibility')
  if (iEci === -1 || (iDisplay === -1 && iModel === -1)) return []

  const cell = (row: string[], idx: number) => (idx >= 0 && idx < row.length ? text(row[idx]) : null)
  const byName = new Map<string, Omit<ArenaRow, 'rank' | 'published_on'>>()
  let latestDate: string | null = null

  for (let i = 1; i < table.length; i++) {
    const r = table[i]
    const name = cell(r, iDisplay) ?? cell(r, iModel)
    const rating = finite(cell(r, iEci))
    if (!name || rating === null) continue
    const low = finite(cell(r, iLow))
    const high = finite(cell(r, iHigh))
    const date = cell(r, iDate)
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && (!latestDate || date > latestDate)) {
      latestDate = date
    }
    const rounded = round(rating, 2)
    const prev = byName.get(name)
    if (prev && prev.rating >= rounded) continue
    byName.set(name, {
      arena: 'eci',
      model_name: name,
      organization: cell(r, iOrg),
      license: eciLicense(cell(r, iGroup), cell(r, iAccess)),
      rating: rounded,
      rating_lower: low === null ? null : round(low, 2),
      rating_upper: high === null ? null : round(high, 2),
      votes: null,
    })
  }

  return [...byName.values()]
    .sort((a, b) => b.rating - a.rating)
    .map((row, idx) => ({ ...row, rank: idx + 1, published_on: latestDate }))
}

/**
 * Size and licence from `/api/models/{repo}?expand[]=safetensors&expand[]=cardData`.
 * Size is the weights as stored, in billions -- what memory has to hold.
 */
export function huggingFaceDetails(payload: unknown): HuggingFaceDetails {
  if (!isRecord(payload)) return { parameters_b: null, license: null }
  const total = isRecord(payload.safetensors) ? finite(payload.safetensors.total) : null
  const card = isRecord(payload.cardData) ? payload.cardData : {}
  const rawLicense = Array.isArray(card.license) ? card.license[0] : card.license
  let license = text(rawLicense)
  if (license === 'other') license = text(card.license_name) ?? 'other'
  if (!license && Array.isArray(payload.tags)) {
    const tag = payload.tags.find((t) => typeof t === 'string' && t.startsWith('license:'))
    license = typeof tag === 'string' ? text(tag.slice('license:'.length)) : null
  }
  return {
    parameters_b: total && total > 0 ? round(total / 1e9, 2) : null,
    license,
  }
}

/**
 * Whether a model's `config.json` describes a mixture of experts: any count of
 * experts above one, at any depth (a vision model nests its text config). The
 * per-token and shared counts are not the number of experts. Null when there is
 * no config to read.
 */
export function isMixtureOfExperts(config: unknown): boolean | null {
  if (!isRecord(config)) return null
  return Object.entries(config).some(([key, value]) =>
    isRecord(value)
      ? isMixtureOfExperts(value)
      : /(^|_)experts$/.test(key) && !key.includes('shared') && [value].flat().some((count) => (finite(count) ?? 0) > 1))
}

/**
 * How long a definitive Hugging Face answer stands before the repo is asked
 * again. Short, because a refusal is often a repo not yet public.
 */
export const HF_RECHECK_DAYS = 1

/** Hugging Face will not serve this repo anonymously: gated, private or gone. */
export function isHuggingFaceRefusal(status: number | undefined): boolean {
  return status === 401 || status === 403 || status === 404 || status === 410
}

/**
 * Whether a model still needs its size, licence or kind from Hugging Face. One
 * whose size and kind are both known is never asked again. Otherwise a repo that
 * answered without them, or refused, is left alone for HF_RECHECK_DAYS, unless
 * the model now points at a different repo.
 */
export function needsHuggingFaceLookup(
  repo: string | null | undefined,
  prior: {
    hugging_face_id?: string | null
    parameters_b?: number | null
    mixture_of_experts?: boolean | null
    hf_checked_at?: string | null
  } | undefined,
  now: number,
): boolean {
  if (!repo || (prior?.parameters_b && typeof prior.mixture_of_experts === 'boolean')) return false
  if (!prior?.hf_checked_at || prior.hugging_face_id !== repo) return true
  // An unparseable stamp compares false here, so it is asked again rather than never.
  return !(now - Date.parse(prior.hf_checked_at) < HF_RECHECK_DAYS * 86_400_000)
}

/** The check stamp a model keeps: a stamp belongs to the repo it was taken for. */
export function carriedHuggingFaceCheck(
  repo: string | null,
  prior: { hugging_face_id?: string | null; hf_checked_at?: string | null } | undefined,
  checkedNow: boolean,
  stamp: string,
): string | null {
  if (repo && checkedNow) return stamp
  return prior?.hugging_face_id === repo ? prior?.hf_checked_at ?? null : null
}
