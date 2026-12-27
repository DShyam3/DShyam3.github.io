import { describe, expect, it } from 'vitest';
import {
  arenaIsOpen,
  bestArenaByKey,
  blendedPerMillion,
  catalogueByKey,
  formatBenchmarkScore,
  formatContext,
  formatPerMillion,
  licenceKind,
  licenceName,
  modelKey,
  modelSize,
  unifiedBenchmarkRows,
  valueScatterPoints,
  type AiModelRow,
  type ArenaScoreRow,
} from './ai-catalogue';

const arena = (model_name: string, rating: number, license = 'Proprietary'): ArenaScoreRow => ({
  model_name,
  organization: null,
  license,
  rating,
  rating_lower: null,
  rating_upper: null,
  votes: null,
  rank: null,
  published_on: null,
});

describe('licenceKind', () => {
  it('splits closed, permissive and conditional licences', () => {
    expect(licenceKind(false, null)).toBe('closed');
    expect(licenceKind(true, 'apache-2.0')).toBe('open-source');
    expect(licenceKind(true, 'MIT')).toBe('open-source');
    expect(licenceKind(true, 'tencent-hy-license')).toBe('open-weights');
    expect(licenceKind(true, null)).toBe('open-weights');
  });

  it('reads Arena licences', () => {
    expect(arenaIsOpen({ license: 'Proprietary' })).toBe(false);
    expect(arenaIsOpen({ license: 'MIT' })).toBe(true);
    expect(arenaIsOpen({ license: null })).toBe(false);
  });

  it('names licences', () => {
    expect(licenceName('apache-2.0', 'open-source')).toBe('Apache 2.0');
    expect(licenceName(null, 'closed')).toBe('Proprietary');
    expect(licenceName('kimi-k3.1-pro', 'open-weights')).toBe('kimi-k3.1-pro');
  });
});

describe('modelKey and bestArenaByKey', () => {
  it('matches Arena effort variants to the catalogue name', () => {
    expect(modelKey('Claude Opus 5.5 (High)')).toBe(modelKey('Claude Opus 5.5'));
    expect(modelKey('Gemini 3.1 Pro Preview')).toBe('gemini 3 1 pro');
    expect(modelKey('GPT-5.2 Chat (20260210)')).toBe(modelKey('GPT-5.2 Chat'));
    expect(modelKey('Qwen3.8-Max')).toBe(modelKey('Qwen3.8 Max'));
  });

  it('drops only effort and date suffixes, so another listing keeps its own key', () => {
    expect(modelKey('Claude Opus 4.5 (High, 32K, 20251101)')).toBe('claude opus 4 5');
    expect(modelKey('Gemini 2.5 Flash-Lite Preview (Non-Thinking, 09-2025)')).toBe('gemini 2 5 flash lite');
    expect(modelKey('GPT-5.5 (xHigh, Codex Harness)')).toBe('gpt 5 5');
    expect(modelKey('Gemini 2.5 Pro (Jun 2025)')).toBe('gemini 2 5 pro');
    expect(modelKey('Alpha Pro (No Thinking, 32K reasoning)')).toBe('alpha pro');
    expect(modelKey('Alpha Pro (Extra High)')).toBe('alpha pro');
    expect(modelKey('Alpha Pro (Fast)')).not.toBe(modelKey('Alpha Pro'));
    expect(modelKey('Alpha Coder (7B)')).not.toBe(modelKey('Alpha Coder (1.5B)'));
    expect(modelKey('Command R+ (08-2024)')).not.toBe(modelKey('Command R (08-2024)'));
  });

  it('keeps the best-rated variant per model', () => {
    const best = bestArenaByKey([arena('Claude Opus 5 (High)', 1490), arena('Claude Opus 5 (Max)', 1489), arena('Claude Opus 5', 1480)]);
    expect(best.size).toBe(1);
    expect(best.get('claude opus 5')?.rating).toBe(1490);
  });

  it('merges models across benchmarks and sorts by the selected benchmark', () => {
    const rows = unifiedBenchmarkRows(
      {
        text: [arena('Gemini 4 Neon (High)', 1512), arena('Kimi K3 (Max)', 1470, 'MIT')],
        webdev: [arena('Gemini 4 Neon (High)', 1790)],
        vision: [arena('Gemini 4 Neon (High)', 1295)],
        eci: [arena('Gemini 4 Neon', 171.58), arena('Kimi K3', 158.37, 'Non-commercial'), arena('GPT-6.2 Astra', 171.38)],
      },
      'eci',
    );
    expect(rows.map((r) => r.modelName)).toEqual(['Gemini 4 Neon', 'GPT-6.2 Astra', 'Kimi K3']);
    expect(rows[0].scores.text?.rating).toBe(1512);
    expect(rows[0].scores.webdev?.rating).toBe(1790);
    expect(rows[0].scores.vision?.rating).toBe(1295);
    expect(rows[0].scores.eci?.rating).toBe(171.58);
    expect(rows[2].isOpen).toBe(true);
    expect(rows[2].license).toBe('MIT');
    expect(formatBenchmarkScore(171.58, 'eci')).toBe('171.6');
    expect(formatBenchmarkScore(1512.4, 'text')).toBe('1512');
  });
});

describe('modelSize', () => {
  const size = (name: string, parameters_b: number | null, hugging_face_id: string | null = null, mixture_of_experts: boolean | null = null) =>
    modelSize({ name, parameters_b, hugging_face_id, mixture_of_experts });

  it('reads total and active weights from the name', () => {
    expect(size('Qwen4 35B A3B', 56.82)).toEqual({ totalB: 35, activeB: 3 });
    expect(size('LFM2.5-24B-A2B', 23.97)).toEqual({ totalB: 24, activeB: 2 });
    expect(size('Hy-MT2-1.8B', 2.04)).toEqual({ totalB: 1.8, activeB: 1.8 });
    expect(size('Granite 4.2 8B', 8.79)).toEqual({ totalB: 8, activeB: 8 });
  });

  it('falls back to the stored size, then to nothing', () => {
    expect(size('Acme Medium', 74)).toEqual({ totalB: 74, activeB: 74 });
    expect(size('Step 5', null)).toEqual({ totalB: null, activeB: null });
  });

  it('takes what the name leaves out from the repo id', () => {
    expect(size('Acme Super', 124.45, 'acme/Super-120B-A12B-BF16', true)).toEqual({ totalB: 124.45, activeB: 12 });
    expect(size('Acme Large', null, 'acme/Large-1T-A52B')).toEqual({ totalB: 1000, activeB: 52 });
    expect(size('Acme Scout', 108.64, 'acme/Scout-17B-16E-Instruct')).toEqual({ totalB: 108.64, activeB: 17 });
    expect(size('Acme Scout', null, 'acme/Scout-17B-16E-Instruct').totalB).toBeNull();
    expect(size('Acme Small', null, 'acme/small-v2-3.2-3b')).toEqual({ totalB: 3, activeB: 3 });
  });

  it('leaves the active size of a mixture of experts unknown when nothing states it', () => {
    expect(size('Acme Coder Next', 79.67, 'acme/Coder-Next', true)).toEqual({ totalB: 79.67, activeB: null });
    // One that does not say: unknown when very large, dense otherwise.
    expect(size('Acme Large 675B', null)).toEqual({ totalB: 675, activeB: null });
    expect(size('Acme Large 405B', null, null, false)).toEqual({ totalB: 405, activeB: 405 });
    expect(size('Acme Command', 111, 'acme/command')).toEqual({ totalB: 111, activeB: 111 });
    expect(size('Acme 8B', 8.1, 'acme/8b', false)).toEqual({ totalB: 8, activeB: 8 });
  });
});

describe('formatting', () => {
  it('prices per million tokens', () => {
    expect(formatPerMillion(null)).toBe('—');
    expect(formatPerMillion(0)).toBe('Free');
    expect(formatPerMillion(0.06)).toBe('$0.060');
    expect(formatPerMillion(1.4)).toBe('$1.40');
    expect(formatPerMillion(75)).toBe('$75');
  });

  it('writes context windows', () => {
    expect(formatContext(1048576)).toBe('1M');
    expect(formatContext(131072)).toBe('131K');
    expect(formatContext(null)).toBe('—');
  });
});

const model = (
  name: string,
  input: number | null,
  output: number | null,
  is_open_weight = false,
): AiModelRow => ({
  id: name,
  name,
  author: 'acme',
  listed_at: null,
  context_length: 128000,
  input_usd_per_mtok: input,
  output_usd_per_mtok: output,
  is_open_weight,
  hugging_face_id: null,
  license: is_open_weight ? 'MIT' : null,
  parameters_b: null,
  mixture_of_experts: null,
});

describe('blendedPerMillion and valueScatterPoints', () => {
  it('computes 3:1 blended price and rejects missing or negative values', () => {
    expect(blendedPerMillion(1, 5)).toBe(2);
    expect(blendedPerMillion(0, 0)).toBe(0);
    expect(blendedPerMillion(null, 5)).toBeNull();
    expect(blendedPerMillion(-1, 5)).toBeNull();
  });

  it('prices a model from its own plain listing, whatever the order', () => {
    const priced = catalogueByKey([
      model('Alpha Pro (Fast)', 12, 60),
      model('Alpha Pro (2026-11-20)', 5, 20),
      model('Alpha Pro', 2, 10),
    ]);
    expect(priced.get(modelKey('Alpha Pro (High)'))?.input_usd_per_mtok).toBe(2);
    // Newest first, as the page reads them.
    const dated = catalogueByKey([model('Beta (June 2026)', 1, 2), model('Beta (May 2025)', 9, 9)]);
    expect(dated.get('beta')?.input_usd_per_mtok).toBe(1);
  });

  it('joins benchmark rows with positive priced models sorted by score', () => {
    const priced = catalogueByKey([
      model('Alpha Pro', 2, 10, false),
      model('Beta Open', 0.2, 0.6, true),
      model('Free Model', 0, 0, true),
    ]);
    const points = valueScatterPoints(
      [
        arena('Alpha Pro (High)', 1490),
        arena('Beta Open', 1430, 'MIT'),
        arena('Free Model', 1400, 'MIT'),
        arena('Unpriced Model', 1500),
      ],
      priced,
    );
    expect(points.map((p) => p.name)).toEqual(['Alpha Pro (High)', 'Beta Open']);
    expect(points[0].blendedUsd).toBe(4);
    expect(points[0].isOpen).toBe(false);
    expect(points[1].blendedUsd).toBeCloseTo(0.3);
    expect(points[1].isOpen).toBe(true);
  });
});
