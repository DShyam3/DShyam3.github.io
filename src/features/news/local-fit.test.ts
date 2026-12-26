import { describe, expect, it } from 'vitest';
import { fitModel, largestAtFullSpeedB, memoryNeededGb, parseMachine } from './local-fit';

const DESKTOP = {
  id: 'big',
  name: 'Big Compute',
  brand: 'Custom',
  specs: [
    '- Case: [NCASE Formd T1 V2.5](https://ncased.com/x) (£172.00)',
    '- CPU: [AMD Ryzen 7 9800X 3D](https://www.amazon.co.uk/dp/1) (£372.00)',
    '- GPU: [MSI GeForce RTX 5080 16G INSPIRE](https://www.amazon.co.uk/dp/2) (£1179.90)',
    '- RAM: [GSkill Trident Z5 Neo DDR5 64GB](https://www.amazon.co.uk/dp/3) (£200.00)',
  ].join('\n'),
};

const LAPTOP = {
  id: 'mbp',
  name: 'Daily Driver',
  brand: 'Apple',
  specs: '- Model: Macbook Pro 13 (£2499.00)\n- Chip: M1 Chip\n- RAM: 16gb Ram\n- SSD: 512gb SSD',
};

describe('parseMachine', () => {
  it('reads a discrete-GPU desktop from build-list specs', () => {
    expect(parseMachine(DESKTOP)).toEqual({
      id: 'big',
      name: 'Big Compute',
      summary: 'RTX 5080 · 16 GB VRAM + 64 GB RAM',
      kind: 'discrete',
      ramGb: 64,
      vramGb: 16,
      fastGb: 15,
      slowGb: 56,
      fastBandwidth: 960,
      slowBandwidth: 80,
    });
  });

  it('reads an Apple Silicon laptop as unified memory with the GPU share', () => {
    const machine = parseMachine(LAPTOP)!;
    expect(machine.kind).toBe('unified');
    expect(machine.summary).toBe('Apple M1 · 16 GB unified memory');
    expect(machine.fastGb).toBe(10.7);
    expect(machine.fastBandwidth).toBe(68);
    expect(machine.slowGb).toBe(0);
  });

  it('takes VRAM from the GPU table when the spec line does not say it', () => {
    const machine = parseMachine({ id: 'x', name: 'Rig', specs: 'GPU: RTX 4070 Ti Super\nRAM: 32 GB DDR4' })!;
    expect(machine.vramGb).toBe(16);
    expect(machine.fastBandwidth).toBe(672);
    expect(machine.slowBandwidth).toBe(45);
  });

  it('adds up a RAM kit and names a non-GeForce GPU by its own spec text', () => {
    const machine = parseMachine({ id: 'r', name: 'Red Rig', specs: 'GPU: Radeon RX 7900 XTX 24GB\nRAM: 2x16GB DDR5' })!;
    expect(machine.ramGb).toBe(32);
    expect(machine.vramGb).toBe(24);
    expect(machine.fastBandwidth).toBeNull();
    expect(machine.summary).toBe('Radeon RX 7900 XTX 24GB · 24 GB VRAM + 32 GB RAM');
  });

  it('never reads a memory type or a GPU name as a kit', () => {
    expect(parseMachine({ id: 'l', name: 'Thin', specs: 'CPU: Ryzen AI 9\nRAM: LPDDR5X 32GB' })!.ramGb).toBe(32);
    expect(parseMachine({ id: 'g', name: 'Rig', specs: 'GPU: RTX 4090 GDDR6X 24GB\nRAM: 64GB DDR5' })!.vramGb).toBe(24);
    expect(parseMachine({ id: 'w', name: 'Rig', specs: 'GPU: Gigabyte RTX 4080 Windforce 3X 16G\nRAM: 32GB DDR5' })!.vramGb).toBe(16);
  });

  it('skips wishlist items and rows without a memory size', () => {
    expect(parseMachine({ ...LAPTOP, is_wishlist: true })).toBeNull();
    expect(parseMachine({ id: 'm', name: 'Mac Mini M4', specs: '' })).toBeNull();
    expect(parseMachine({ id: 'p', name: 'Pen', specs: 'Colour: black' })).toBeNull();
  });

  it('falls back to CPU only without a GPU', () => {
    const machine = parseMachine({ id: 'n', name: 'NAS', specs: 'CPU: Intel N100\nRAM: 16GB DDR5' })!;
    expect(machine.kind).toBe('cpu');
    expect(machine.fastGb).toBe(0);
    expect(machine.slowGb).toBe(8);
  });
});

describe('memoryNeededGb', () => {
  it('is the weights at a precision plus 10% and 1 GB', () => {
    expect(memoryNeededGb(8, 8.5)).toBe(10.4); // 8.5 GB weights
    expect(memoryNeededGb(70, 4.85)).toBe(47.7);
  });
});

describe('fitModel', () => {
  const desktop = parseMachine(DESKTOP)!;
  const laptop = parseMachine(LAPTOP)!;

  it('runs a small dense model fully on the GPU at the best usable precision', () => {
    const fit = fitModel(desktop, 8);
    expect(fit.quant?.id).toBe('q8');
    expect(fit.placement).toBe('gpu');
    expect(fit.tokensPerSecond).toBeCloseTo(67.8, 1);
    expect(fit.verdict).toBe('great');
  });

  it('drops to 4-bit when 8-bit would fit but crawl', () => {
    const fit = fitModel(laptop, 8);
    expect(fit.quant?.id).toBe('q4');
    expect(fit.tokensPerSecond).toBeCloseTo(8.4, 1);
    expect(fit.verdict).toBe('usable');
  });

  it('spills a large dense model into system RAM, slowly', () => {
    const fit = fitModel(desktop, 70);
    expect(fit.placement).toBe('split');
    expect(fit.quant?.id).toBe('q4');
    expect(fit.tokensPerSecond).toBeCloseTo(1.6, 1);
    expect(fit.verdict).toBe('slow');
  });

  it('keeps a mixture of experts fast when it spills, since few weights are read per token', () => {
    const fit = fitModel(desktop, 35, 3);
    expect(fit.placement).toBe('split');
    expect(fit.verdict).toBe('great');
  });

  it('gives no speed, rather than a slow one, when the active size is unknown', () => {
    expect(fitModel(desktop, 80).verdict).toBe('slow');
    expect(fitModel(desktop, 80, null)).toMatchObject({ placement: 'split', tokensPerSecond: null, verdict: 'fits' });
    expect(fitModel(desktop, 671, null).verdict).toBe('no');
  });

  it('says no when the model fits nowhere', () => {
    expect(fitModel(laptop, 35, 3).verdict).toBe('no');
    expect(fitModel(desktop, 671, 37).verdict).toBe('no');
  });

  it('gives no speed when the bandwidth is unknown', () => {
    const unknown = { ...desktop, fastBandwidth: null };
    expect(fitModel(unknown, 8)).toMatchObject({ placement: 'gpu', tokensPerSecond: null, verdict: 'fits' });
  });

  it('still calls a spill slow when the GPU bandwidth is unknown but the RAM share alone is too slow', () => {
    const unknown = { ...desktop, fastBandwidth: null };
    expect(fitModel(unknown, 70)).toMatchObject({ placement: 'split', tokensPerSecond: null, verdict: 'slow' });
    // A small mixture of experts could still be quick, so it stays "fits".
    expect(fitModel(unknown, 35, 3)).toMatchObject({ placement: 'split', tokensPerSecond: null, verdict: 'fits' });
  });
});

describe('largestAtFullSpeedB', () => {
  it('is the biggest dense model that fits fast memory at 4-bit', () => {
    expect(largestAtFullSpeedB(parseMachine(DESKTOP)!)).toBe(20);
    expect(largestAtFullSpeedB(parseMachine(LAPTOP)!)).toBe(14);
  });
});
