/**
 * The model catalogue and leaderboard, shaped into rows. Pure, so the shapes
 * are tested without the network: OpenRouter's `/api/v1/models`, the
 * LMArena leaderboard as the Hugging Face dataset viewer serves it, and a
 * Hugging Face model's card for its size and licence.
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
