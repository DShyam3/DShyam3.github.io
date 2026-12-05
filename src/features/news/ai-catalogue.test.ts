import { describe, expect, it } from 'vitest';
import {
  arenaIsOpen,
  bestArenaByKey,
  formatContext,
  formatPerMillion,
  licenceKind,
  licenceName,
  modelKey,
  modelSize,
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

  it('keeps the best-rated variant per model', () => {
    const best = bestArenaByKey([arena('Claude Opus 5 (High)', 1490), arena('Claude Opus 5 (Max)', 1489), arena('Claude Opus 5', 1480)]);
    expect(best.size).toBe(1);
    expect(best.get('claude opus 5')?.rating).toBe(1490);
  });
});

describe('modelSize', () => {
  it('reads total and active weights from the name', () => {
    expect(modelSize('Qwen4 35B A3B', 56.82)).toEqual({ totalB: 35, activeB: 3 });
    expect(modelSize('LFM2.5-24B-A2B', 23.97)).toEqual({ totalB: 24, activeB: 2 });
    expect(modelSize('Hy-MT2-1.8B', 2.04)).toEqual({ totalB: 1.8, activeB: 1.8 });
    expect(modelSize('Granite 4.2 8B', 8.79)).toEqual({ totalB: 8, activeB: 8 });
  });

  it('falls back to the stored size, then to nothing', () => {
    expect(modelSize('GLM 5.4', 744)).toEqual({ totalB: 744, activeB: 744 });
    expect(modelSize('Step 5', null)).toEqual({ totalB: null, activeB: null });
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
