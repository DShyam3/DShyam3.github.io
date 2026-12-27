/**
 * The synced model catalogue (OpenRouter), benchmarks (LMArena + Epoch ECI)
 * and their join, as plain functions over rows: licence class, size from a
 * name, and which benchmark scores belong to which priced model.
 */

export interface AiModelRow {
  id: string;
  name: string;
  author: string;
  listed_at: string | null;
  context_length: number | null;
  input_usd_per_mtok: number | null;
  output_usd_per_mtok: number | null;
  is_open_weight: boolean;
  hugging_face_id: string | null;
  license: string | null;
  parameters_b: number | null;
  /** Null when the model's config could not be read. */
  mixture_of_experts: boolean | null;
}

export const BENCHMARK_IDS = ['text', 'webdev', 'vision', 'eci'] as const;
export type BenchmarkId = (typeof BENCHMARK_IDS)[number];

export interface BenchmarkMeta {
  label: string;
  title: string;
  hasVotes: boolean;
  decimals: 0 | 1;
}

export const BENCHMARK_META: Record<BenchmarkId, BenchmarkMeta> = {
  text: { label: 'Text', title: 'LMArena Text', hasVotes: true, decimals: 0 },
  webdev: { label: 'Code', title: 'LMArena Code (WebDev)', hasVotes: true, decimals: 0 },
  vision: { label: 'Vision', title: 'LMArena Vision', hasVotes: true, decimals: 0 },
  eci: { label: 'ECI', title: 'Epoch Capabilities Index', hasVotes: false, decimals: 1 },
};

export interface ArenaScoreRow {
  arena?: string;
  model_name: string;
  organization: string | null;
  license: string | null;
  rating: number;
  rating_lower: number | null;
  rating_upper: number | null;
  votes: number | null;
  rank: number | null;
  published_on: string | null;
}

export interface UnifiedBenchmarkRow {
  key: string;
  modelName: string;
  organization: string | null;
  license: string | null;
  isOpen: boolean;
  scores: Partial<Record<BenchmarkId, ArenaScoreRow>>;
}

export function formatBenchmarkScore(rating: number, benchmark: BenchmarkId): string {
  return BENCHMARK_META[benchmark].decimals === 1 ? rating.toFixed(1) : String(Math.round(rating));
}

export type LicenceKind = 'open-source' | 'open-weights' | 'closed';

export const LICENCE_LABELS: Record<LicenceKind, string> = {
  'open-source': 'Open source',
  'open-weights': 'Open weights',
  closed: 'Closed',
};

/** OSI-style licences that let anyone use, change and ship the weights. */
const PERMISSIVE = new Set(['apache-2.0', 'mit', 'bsd-2-clause', 'bsd-3-clause', 'mpl-2.0', 'cc-by-4.0', 'isc', 'unlicense']);

const LICENCE_NAMES: Record<string, string> = {
  'apache-2.0': 'Apache 2.0',
  mit: 'MIT',
  'bsd-2-clause': 'BSD 2-Clause',
  'bsd-3-clause': 'BSD 3-Clause',
  'mpl-2.0': 'MPL 2.0',
  'cc-by-4.0': 'CC BY 4.0',
  proprietary: 'Proprietary',
};

/**
 * Closed when the weights are not published. Published weights under a
 * permissive licence are open source; under anything else (a community or
 * custom licence with conditions) they are open weights.
 */
export function licenceKind(openWeight: boolean, licence: string | null): LicenceKind {
  if (!openWeight) return 'closed';
  return licence && PERMISSIVE.has(licence.toLowerCase()) ? 'open-source' : 'open-weights';
}

/** Arena rows say "Proprietary" for closed models and name the licence otherwise. */
export const arenaIsOpen = (row: Pick<ArenaScoreRow, 'license'>) =>
  Boolean(row.license && row.license.toLowerCase() !== 'proprietary');

export function licenceName(licence: string | null, kind: LicenceKind): string {
  if (!licence) return kind === 'closed' ? 'Proprietary' : 'Licence unknown';
  return LICENCE_NAMES[licence.toLowerCase()] ?? licence;
}

/** How a model was run (effort, thinking budget, precision, harness) or when it was cut: the same model at the same price. */
const RUN_WORD = /^(?:non?|thinking|reasoning|instant|minimal|low|medium|x?high|extra|max|\d+k|preview|codex|harness|nvfp4|bf16|fp\d+)$/;
const DATE_SUFFIX = /^(?:[a-z]+ )?[\d-]{3,}$/;
const isRunSuffix = (part: string) => DATE_SUFFIX.test(part) || part.split(/[\s-]+/).every((word) => RUN_WORD.test(word));

/**
 * A name reduced so the two sources agree: "Claude Opus 5.5 (High)" and
 * "Claude Opus 5.5" both become "claude opus 5 5". Only effort and date
 * suffixes in brackets, and "preview", are dropped: anything else in brackets,
 * such as "(Fast)", and a trailing "+", is a different model with its own price.
 */
export function modelKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(([^)]*)\)/g, (_, inside: string) =>
      ` ${inside.split(',').map((part) => part.trim()).filter((part) => !isRunSuffix(part)).join(' ')} `)
    .replace(/\bpreview\b/g, ' ')
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Each model key's best leaderboard row (a model listed at several efforts keeps its top one). */
export function bestArenaByKey(rows: readonly ArenaScoreRow[]): Map<string, ArenaScoreRow> {
  const best = new Map<string, ArenaScoreRow>();
  for (const row of rows) {
    const key = modelKey(row.model_name);
    const held = best.get(key);
    if (!held || row.rating > held.rating) best.set(key, row);
  }
  return best;
}

/**
 * Combines all four benchmarks onto one row per model key so a reader can
 * compare Text, Code, Vision and Epoch ECI side by side, sorted by `sortBy`.
 */
export function unifiedBenchmarkRows(
  byBenchmark: Record<BenchmarkId, readonly ArenaScoreRow[]>,
  sortBy: BenchmarkId,
): UnifiedBenchmarkRow[] {
  const maps: Record<BenchmarkId, Map<string, ArenaScoreRow>> = {
    text: bestArenaByKey(byBenchmark.text),
    webdev: bestArenaByKey(byBenchmark.webdev),
    vision: bestArenaByKey(byBenchmark.vision),
    eci: bestArenaByKey(byBenchmark.eci),
  };
  const keys = new Set<string>();
  for (const id of BENCHMARK_IDS) {
    for (const key of maps[id].keys()) keys.add(key);
  }

  const unified: UnifiedBenchmarkRow[] = [];
  for (const key of keys) {
    const scores: Partial<Record<BenchmarkId, ArenaScoreRow>> = {};
    for (const id of BENCHMARK_IDS) {
      const hit = maps[id].get(key);
      if (hit) scores[id] = hit;
    }
    const modelName = scores.eci?.model_name ?? scores.text?.model_name ?? scores.webdev?.model_name ?? scores.vision?.model_name;
    if (!modelName) continue;
    const lmOpen = [scores.text, scores.webdev, scores.vision].find((r) => r && arenaIsOpen(r));
    const eciOpen = scores.eci && arenaIsOpen(scores.eci) ? scores.eci : undefined;
    const isOpen = Boolean(lmOpen || eciOpen);
    unified.push({
      key,
      modelName,
      organization: scores.text?.organization ?? scores.eci?.organization ?? scores.webdev?.organization ?? scores.vision?.organization ?? null,
      license: isOpen ? (lmOpen?.license ?? eciOpen?.license ?? null) : 'Proprietary',
      isOpen,
      scores,
    });
  }

  const scoreOf = (row: UnifiedBenchmarkRow, id: BenchmarkId) => row.scores[id]?.rating ?? -Infinity;
  return unified.sort((a, b) => {
    const primary = scoreOf(b, sortBy) - scoreOf(a, sortBy);
    if (primary !== 0) return primary;
    for (const id of BENCHMARK_IDS) {
      if (id === sortBy) continue;
      const diff = scoreOf(b, id) - scoreOf(a, id);
      if (diff !== 0) return diff;
    }
    return a.modelName.localeCompare(b.modelName);
  });
}

/** Each model key's catalogue row, for pricing a leaderboard row: the plain listing before a dated or preview one, then the newest. */
export function catalogueByKey(models: readonly AiModelRow[]): Map<string, AiModelRow> {
  const plain = (model: AiModelRow) => !/\(|preview/i.test(model.name);
  const byKey = new Map<string, AiModelRow>();
  for (const model of models) {
    const key = modelKey(model.name);
    const held = byKey.get(key);
    if (!held || (plain(model) && !plain(held))) byKey.set(key, model);
  }
  return byKey;
}

export interface ModelSize {
  /** Billions of weights memory must hold. */
  totalB: number | null;
  /** Billions read per token: fewer than total for a mixture of experts, null when that is not published. */
  activeB: number | null;
}

/** A guess: past this most models are a mixture of experts, so one that does not say is given no speed. A few dense ones lose theirs. */
const DENSE_MAX_B = 150;

/**
 * Size from the name where it states one ("Qwen4 35B A3B": 35 total, 3
 * active), else the stored weights. The name wins because a checkpoint's
 * stored total can include vision or draft heads a text runner never loads.
 * The repo id fills what both leave out ("…-120B-A12B", or "17B-128E" for 17
 * active). A mixture of experts whose active size is nowhere stays unknown, and
 * so does a very large model that does not say whether it is one.
 */
export function modelSize(
  { name, parameters_b: storedB, hugging_face_id, mixture_of_experts }:
    Pick<AiModelRow, 'name' | 'parameters_b' | 'hugging_face_id' | 'mixture_of_experts'>,
): ModelSize {
  const repo = hugging_face_id ?? '';
  const named = name.match(/(?<![a-z\d.])(\d+(?:\.\d+)?)\s?b\b/i);
  const inRepo = repo.match(/(?<![a-z\d.])(\d+(?:\.\d+)?)([bt])\b(?!-\d+e\b)/i);
  const repoB = inRepo ? Number(inRepo[1]) * (inRepo[2].toLowerCase() === 't' ? 1000 : 1) : null;
  const active = `${name} ${repo}`.match(/(?<![a-z\d])a(\d+(?:\.\d+)?)b\b/i) ?? repo.match(/(?<![a-z\d.])(\d+)b-\d+e\b/i);
  const totalB = named ? Number(named[1]) : storedB ?? repoB;
  const mixture = mixture_of_experts ?? (totalB !== null && totalB > DENSE_MAX_B);
  const activeB = active ? Number(active[1]) : mixture ? null : totalB;
  return { totalB, activeB: activeB !== null && totalB !== null ? Math.min(activeB, totalB) : activeB };
}

export const formatBillions = (b: number) => (b >= 10 ? `${Math.round(b)}B` : `${Math.round(b * 10) / 10}B`);

/** "$0.06" per million tokens; "Free" at zero; a dash when unknown. */
export function formatPerMillion(usd: number | null): string {
  if (usd === null) return '—';
  if (usd === 0) return 'Free';
  return `$${usd < 0.1 ? usd.toFixed(3) : usd < 10 ? usd.toFixed(2) : usd.toFixed(0)}`;
}

/** Context window: "128K", "1M". */
export function formatContext(tokens: number | null): string {
  if (!tokens) return '—';
  if (tokens >= 1_000_000) return `${Math.round(tokens / 100_000) / 10}M`;
  return `${Math.round(tokens / 1000)}K`;
}

/**
 * Standard 3:1 input-to-output blended price per million tokens so models can
 * sit on a single price axis. Returns null when either side is missing.
 */
export function blendedPerMillion(input: number | null, output: number | null): number | null {
  if (input === null || output === null || !Number.isFinite(input) || !Number.isFinite(output)) return null;
  if (input < 0 || output < 0) return null;
  return (3 * input + output) / 4;
}

export interface ValueScatterPoint {
  key: string;
  name: string;
  organization: string | null;
  rating: number;
  blendedUsd: number;
  inputUsd: number;
  outputUsd: number;
  isOpen: boolean;
  license: string | null;
}

/**
 * Joins one benchmark's top row per model with OpenRouter pricing for a
 * Score-vs-Price scatter plot. Excludes unpriced and $0 models because the
 * x-axis is logarithmic.
 */
export function valueScatterPoints(
  rows: readonly ArenaScoreRow[],
  priced: Map<string, AiModelRow>,
): ValueScatterPoint[] {
  const best = bestArenaByKey(rows);
  const points: ValueScatterPoint[] = [];
  for (const [key, row] of best) {
    const model = priced.get(key);
    if (!model) continue;
    const blended = blendedPerMillion(model.input_usd_per_mtok, model.output_usd_per_mtok);
    if (blended === null || blended <= 0 || model.input_usd_per_mtok === null || model.output_usd_per_mtok === null) continue;
    const isOpen = arenaIsOpen(row) || model.is_open_weight;
    points.push({
      key,
      name: row.model_name,
      organization: row.organization ?? model.author ?? null,
      rating: row.rating,
      blendedUsd: blended,
      inputUsd: model.input_usd_per_mtok,
      outputUsd: model.output_usd_per_mtok,
      isOpen,
      license: isOpen ? (row.license ?? model.license) : 'Proprietary',
    });
  }
  return points.sort((a, b) => b.rating - a.rating);
}
