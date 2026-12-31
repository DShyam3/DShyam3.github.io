import { assertEquals, assertJsonEquals } from '../_shared/test-assert.ts'
import {
  arenaRows, carriedHuggingFaceCheck, eciRows, HF_RECHECK_DAYS, huggingFaceDetails, isHuggingFaceRefusal, isMixtureOfExperts, modelRows,
  needsHuggingFaceLookup,
} from './catalogue.ts'

Deno.test('modelRows splits names, converts prices, and keeps one row per model', () => {
  const rows = modelRows({
    data: [
      {
        id: 'qwen/qwen4-35b-a3b',
        name: 'Qwen: Qwen4 35B A3B',
        created: 1796350868,
        context_length: 1048576,
        pricing: { prompt: '0.00000006', completion: '0.00000036' },
        is_open_weight: true,
        hugging_face_id: 'Qwen/Qwen4-35B-A3B',
      },
      { id: 'qwen/qwen4-35b-a3b:free', name: 'Qwen: Qwen4 35B A3B (free)', pricing: { prompt: '0', completion: '0' } },
      { id: 'recursive/flint-v1.1:free', name: 'Recursive: Flint 1.1 (free)', pricing: { prompt: '0', completion: '0' } },
      { id: '~google/gemini-carbon-latest', name: 'Google: Gemini Carbon' },
      { id: 'openrouter/auto', name: 'Auto Router', pricing: { prompt: '-1', completion: '-1' } },
      { id: 'evil/model', name: 'Evil: Model', hugging_face_id: '../../etc/passwd' },
    ],
  })
  assertEquals(rows.length, 3)
  assertJsonEquals(rows[0], {
    id: 'qwen/qwen4-35b-a3b',
    name: 'Qwen4 35B A3B',
    author: 'Qwen',
    listed_at: new Date(1796350868 * 1000).toISOString(),
    context_length: 1048576,
    input_usd_per_mtok: 0.06,
    output_usd_per_mtok: 0.36,
    is_open_weight: true,
    hugging_face_id: 'Qwen/Qwen4-35B-A3B',
  })
  assertEquals(rows[1].id, 'recursive/flint-v1.1:free')
  assertEquals(rows[1].name, 'Flint 1.1')
  assertEquals(rows[1].input_usd_per_mtok, 0)
  assertEquals(rows[2].hugging_face_id, null)
  assertEquals(rows[2].is_open_weight, false)
})

Deno.test('modelRows tolerates a broken payload', () => {
  assertJsonEquals(modelRows(null), [])
  assertJsonEquals(modelRows({ data: 'nope' }), [])
})

Deno.test('arenaRows keeps valid rows and rounds', () => {
  const rows = arenaRows(
    {
      rows: [
        {
          row: {
            model_name: 'Claude Opus 5.5 (High)',
            organization: 'anthropic',
            license: 'Proprietary',
            rating: 1507.0327,
            rating_lower: 1501.395,
            rating_upper: 1512.67,
            vote_count: 18959.0,
            rank: 5,
            leaderboard_publish_date: '2026-11-22',
          },
        },
        { row: { model_name: 'No rating' } },
        { nope: true },
      ],
    },
    'text',
  )
  assertJsonEquals(rows, [
    {
      arena: 'text',
      model_name: 'Claude Opus 5.5 (High)',
      organization: 'anthropic',
      license: 'Proprietary',
      rating: 1507.03,
      rating_lower: 1501.4,
      rating_upper: 1512.67,
      votes: 18959,
      rank: 5,
      published_on: '2026-11-22',
    },
  ])
})

Deno.test('eciRows parses CSV, sorts by score, assigns ranks, and maps accessibility', () => {
  const csv = [
    'Model,Display name,eci,eci_ci_low,eci_ci_high,date,Organization,Country (of organization),Model accessibility,Accessibility group,model_versions',
    'Kimi K3,Kimi K3,158.37,156.41,160.48,2026-07-16,Moonshot,China,"Open weights (non-commercial)",Open weights,',
    'Claude Fable 5.2,"Claude Fable 5.2",172.874,169.46,176.52,2026-11-09,Anthropic,USA,API access,Closed weights,',
    'DeepSeek V4.1,DeepSeek V4.1,159.23,157.07,161.6,2026-11-20,DeepSeek,China,Open weights (unrestricted),Open weights,',
    'Missing Score,Missing Score,,100,110,2026-11-21,Nobody,USA,API access,Closed weights,',
  ].join('\r\n')

  assertJsonEquals(eciRows(csv), [
    {
      arena: 'eci',
      model_name: 'Claude Fable 5.2',
      organization: 'Anthropic',
      license: 'Proprietary',
      rating: 172.87,
      rating_lower: 169.46,
      rating_upper: 176.52,
      votes: null,
      rank: 1,
      published_on: '2026-11-20',
    },
    {
      arena: 'eci',
      model_name: 'DeepSeek V4.1',
      organization: 'DeepSeek',
      license: 'Unrestricted',
      rating: 159.23,
      rating_lower: 157.07,
      rating_upper: 161.6,
      votes: null,
      rank: 2,
      published_on: '2026-11-20',
    },
    {
      arena: 'eci',
      model_name: 'Kimi K3',
      organization: 'Moonshot',
      license: 'Non-commercial',
      rating: 158.37,
      rating_lower: 156.41,
      rating_upper: 160.48,
      votes: null,
      rank: 3,
      published_on: '2026-11-20',
    },
  ])
  assertJsonEquals(eciRows(''), [])
})

Deno.test('huggingFaceDetails reads size and licence, falling back to tags and license_name', () => {
  assertJsonEquals(
    huggingFaceDetails({ safetensors: { total: 56823261843 }, cardData: { license: 'apache-2.0' } }),
    { parameters_b: 56.82, license: 'apache-2.0' },
  )
  assertJsonEquals(
    huggingFaceDetails({ cardData: { license: 'other', license_name: 'kimi-license' } }),
    { parameters_b: null, license: 'kimi-license' },
  )
  assertJsonEquals(huggingFaceDetails({ tags: ['text-generation', 'license:mit'] }), { parameters_b: null, license: 'mit' })
  assertJsonEquals(huggingFaceDetails({ error: 'Invalid username or password.' }), { parameters_b: null, license: null })
})

Deno.test('isMixtureOfExperts reads any expert count, nested or listed, and never guesses', () => {
  assertJsonEquals(
    [
      { num_experts: 64, num_experts_per_tok: 8 },
      { text_config: { n_routed_experts: 256 } },
      { moe_num_experts: [64, 64] },
      { num_local_experts: 0, num_experts_per_tok: 2 },
      { hidden_size: 4096, n_shared_experts: 2, n_routed_experts: null },
      null,
    ].map(isMixtureOfExperts),
    [true, true, true, false, false, null],
  )
})

Deno.test('needsHuggingFaceLookup asks once, then leaves a checked repo alone until the recheck is due', () => {
  const now = Date.parse('2026-12-07T22:00:00Z')
  const day = 86_400_000
  const repo = 'org/model'
  const stamp = (msAgo: number) => new Date(now - msAgo).toISOString()
  assertJsonEquals(
    [
      needsHuggingFaceLookup(repo, undefined, now), // new model
      needsHuggingFaceLookup(repo, { hugging_face_id: repo }, now), // never checked
      needsHuggingFaceLookup(repo, { hugging_face_id: repo, hf_checked_at: stamp(HF_RECHECK_DAYS * day / 2) }, now), // refused recently
      needsHuggingFaceLookup(repo, { hugging_face_id: repo, hf_checked_at: stamp(HF_RECHECK_DAYS * day) }, now), // recheck due
      needsHuggingFaceLookup(repo, { hugging_face_id: 'org/old', hf_checked_at: stamp(day) }, now), // repo changed
      needsHuggingFaceLookup(repo, { hugging_face_id: repo, hf_checked_at: 'not a date' }, now), // bad stamp
      needsHuggingFaceLookup(repo, { hugging_face_id: repo, parameters_b: 8, mixture_of_experts: false, hf_checked_at: stamp(9 * day) }, now), // complete
      needsHuggingFaceLookup(repo, { hugging_face_id: repo, mixture_of_experts: true, hf_checked_at: stamp(9 * day) }, now), // size never read
      needsHuggingFaceLookup(repo, { hugging_face_id: repo, parameters_b: 8, hf_checked_at: stamp(9 * day) }, now), // kind never read
      needsHuggingFaceLookup(null, undefined, now), // no repo
    ],
    [true, true, false, true, true, true, false, true, true, false],
  )
})

Deno.test('weekly cooldown applies only to definitive checks of the same repository', () => {
  const repo = 'org/model'
  const stamp = '2026-12-01T00:00:00.000Z'
  const now = Date.parse(stamp)
  const week = 7 * 86_400_000
  const prior = { hugging_face_id: repo, hf_checked_at: stamp }
  assertEquals(needsHuggingFaceLookup(repo, prior, now + week - 1), false)
  assertEquals(needsHuggingFaceLookup(repo, prior, now + week), true)
  assertEquals(needsHuggingFaceLookup('org/new', { ...prior, parameters_b: 8, mixture_of_experts: false }, now), true)
  for (const status of [undefined, 429, 503]) {
    const checked = carriedHuggingFaceCheck(repo, prior, isHuggingFaceRefusal(status), new Date(now + week).toISOString())
    assertEquals(checked, stamp)
    assertEquals(needsHuggingFaceLookup(repo, { ...prior, hf_checked_at: checked }, now + week), true)
  }
})

Deno.test('isHuggingFaceRefusal counts gated, private and gone repos, not outages', () => {
  assertJsonEquals([401, 403, 404, 410].map(isHuggingFaceRefusal), [true, true, true, true])
  assertJsonEquals([429, 500, 503].map(isHuggingFaceRefusal), [false, false, false])
})

Deno.test('carriedHuggingFaceCheck stamps a checked repo, keeps a stamp for the same repo, drops it for a new one', () => {
  const prior = { hugging_face_id: 'org/model', hf_checked_at: '2026-12-06T00:00:00.000Z' }
  const now = '2026-12-07T22:00:00.000Z'
  assertJsonEquals(
    [
      carriedHuggingFaceCheck('org/model', prior, true, now),
      carriedHuggingFaceCheck('org/model', prior, false, now),
      carriedHuggingFaceCheck('org/renamed', prior, false, now),
      carriedHuggingFaceCheck(null, prior, false, now),
      carriedHuggingFaceCheck('org/model', undefined, false, now),
    ],
    [now, prior.hf_checked_at, null, null, null],
  )
})
