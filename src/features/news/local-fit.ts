/**
 * Which open models a machine in the inventory can run, and roughly how fast.
 *
 * Rules over rows, no model: a machine is read from its free-text specs, a
 * model's memory need is its weights at a precision plus headroom, and speed
 * is memory bandwidth over the bytes each token has to read. Every figure is
 * an estimate and the page says so; the arithmetic is here so it is tested.
 */

export interface InventoryDevice {
  id: string;
  name: string;
  brand?: string | null;
  specs: string | null;
  is_wishlist?: boolean | null;
  /** The day it was sold, lost or otherwise went. */
  gone_on?: string | null;
}

export interface Machine {
  id: string;
  name: string;
  /** One line describing the hardware that matters, for the card. */
  summary: string;
  kind: 'unified' | 'discrete' | 'cpu';
  ramGb: number;
  vramGb: number | null;
  /** Memory a model runs in at full speed: VRAM, or the GPU's share of unified memory. */
  fastGb: number;
  /** Memory a model can spill into, slowly: system RAM behind a discrete GPU. */
  slowGb: number;
  /** GB/s, or null when the part is not in the tables below. */
  fastBandwidth: number | null;
  slowBandwidth: number | null;
}

export interface Quant {
  id: 'fp16' | 'q8' | 'q4';
  label: string;
  /** Effective bits per weight, scales included (Q8_0 ≈ 8.5, Q4_K_M ≈ 4.85). */
  bits: number;
}

export const QUANTS: readonly Quant[] = [
  { id: 'fp16', label: '16-bit', bits: 16 },
  { id: 'q8', label: '8-bit', bits: 8.5 },
  { id: 'q4', label: '4-bit', bits: 4.85 },
];
const Q4 = QUANTS[2];

/** Real decoders reach about this share of a memory bus's rated bandwidth. */
const BANDWIDTH_EFFICIENCY = 0.6;
/** Context cache and runtime buffers: 10% of the weights plus a fixed 1 GB (about an 8k context). */
const overheadGb = (weightsGb: number) => weightsGb * 0.1 + 1;
/** Left for the OS and apps when a model spills into system RAM. */
const SYSTEM_RESERVE_GB = 8;
/** Driver and display take a little of a GPU's VRAM. */
const VRAM_RESERVE_GB = 1;

export const USABLE_TOKENS_PER_SECOND = 5;
export const GREAT_TOKENS_PER_SECOND = 20;

/** Memory bandwidth in GB/s by Apple chip. */
const APPLE_BANDWIDTH: Record<string, number> = {
  m1: 68, 'm1 pro': 200, 'm1 max': 400, 'm1 ultra': 800,
  m2: 100, 'm2 pro': 200, 'm2 max': 400, 'm2 ultra': 800,
  m3: 100, 'm3 pro': 150, 'm3 max': 400, 'm3 ultra': 819,
  m4: 120, 'm4 pro': 273, 'm4 max': 546,
  m5: 153,
};

/** [VRAM GB, bandwidth GB/s] by GeForce model. */
const NVIDIA: Record<string, [number, number]> = {
  '3060': [12, 360], '3070': [8, 448], '3080': [10, 760], '3090': [24, 936],
  '4060': [8, 272], '4060 ti': [8, 288], '4070': [12, 504], '4070 super': [12, 504],
  '4070 ti': [12, 504], '4070 ti super': [16, 672], '4080': [16, 717], '4080 super': [16, 736], '4090': [24, 1008],
  '5060': [8, 448], '5060 ti': [16, 448], '5070': [12, 672], '5070 ti': [16, 896], '5080': [16, 960], '5090': [32, 1792],
};

/** shortcut: system RAM speed guessed from its generation; read the MT/s from specs if it starts to matter. */
const ramBandwidth = (ram: string) => (/ddr5/i.test(ram) ? 80 : /ddr4/i.test(ram) ? 45 : 60);

/** "Label: value" lines, bold marks removed, markdown links reduced to their text and trailing prices dropped. */
function specLines(specs: string): Map<string, string> {
  const lines = new Map<string, string>();
  for (const raw of specs.split('\n')) {
    const line = raw.replace(/\*\*/g, '').trim().replace(/^[-*•]\s+/, '');
    const colon = line.indexOf(':');
    if (colon <= 0 || colon > 28) continue;
    const value = line
      .slice(colon + 1)
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\s*\(\s*[£$€][^)]*\)\s*$/, '')
      .trim();
    lines.set(line.slice(0, colon).trim().toLowerCase(), value);
  }
  return lines;
}

/**
 * "64GB", "1 TB", "16G". With `kits`, "2x16GB" and "16GB x2" are 32: only RAM lines are kits,
 * since a GPU name such as "Windforce 3X 16G" is not. The leading \b keeps
 * "LPDDR5X 32GB" and "GDDR6X 24GB" from reading as multipliers.
 */
const gigabytes = (text: string | undefined, kits = false): number | null => {
  const match = text?.match(/(?:\b(\d{1,2})\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(tb|gb?)\b(?:\s*\(?[x×]\s*(\d)\b)?/i);
  if (!match) return null;
  return Number((kits && (match[1] ?? match[4])) || 1) * Number(match[2]) * (match[3].toLowerCase() === 'tb' ? 1024 : 1);
};

const firstOf = (lines: Map<string, string>, labels: readonly string[]) =>
  labels.map((label) => lines.get(label)).find((value) => value !== undefined);

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * A machine from an inventory row, or null when its specs do not give enough
 * to judge (no memory size).
 */
export function parseMachine(device: InventoryDevice): Machine | null {
  if (!device.specs || device.is_wishlist || device.gone_on) return null;
  const lines = specLines(device.specs);
  const ram = firstOf(lines, ['ram', 'memory', 'unified memory']);
  const ramGb = gigabytes(ram, true);
  if (!ramGb) return null;

  const cpu = firstOf(lines, ['chip', 'soc', 'cpu', 'processor']);
  const chipText = [cpu, lines.get('model'), device.name].join(' ');
  // Intel sold a "Core m3", and a PC's own name can hold "M2".
  const otherMaker = /intel|\bamd\b|ryzen|threadripper|xeon|snapdragon|core\s+m\d/i.test(cpu ?? '');
  const apple = otherMaker ? null : chipText.match(/\bM([1-5])(?:\s+(Pro|Max|Ultra))?\b/i);
  if (apple) {
    const tier = apple[2] ? ` ${apple[2].charAt(0).toUpperCase()}${apple[2].slice(1).toLowerCase()}` : '';
    const chip = `m${apple[1]}${tier.toLowerCase()}`;
    // macOS lets the GPU wire about two thirds of memory, three quarters above 36 GB.
    const fastGb = round1(ramGb * (ramGb > 36 ? 0.75 : 0.67));
    return {
      id: device.id,
      name: device.name,
      summary: `Apple M${apple[1]}${tier} · ${ramGb} GB unified memory`,
      kind: 'unified',
      ramGb,
      vramGb: null,
      fastGb,
      slowGb: 0,
      fastBandwidth: APPLE_BANDWIDTH[chip] ?? null,
      slowBandwidth: null,
    };
  }

  const gpuLine = firstOf(lines, ['gpu', 'graphics', 'graphics card']);
  // Integrated graphics borrow system RAM: a size on that line is not memory of their own.
  const borrowed = /integrated|shared|\biris\b|\bu?hd graphics\b/i.test(gpuLine ?? '') && !/nvidia|geforce|rtx|\brx\b/i.test(gpuLine ?? '');
  const gpu = borrowed ? undefined : gpuLine;
  // A laptop part shares the desktop card's name but not its memory or its speed.
  const laptop = /laptop|mobile|max-q/i.test(gpu ?? '');
  // Every four-digit number is tried, since a year can come before the model.
  const key = laptop ? undefined : [...(gpu ?? '').matchAll(/\b(?:RTX\s*)?(\d{4})(\s*Ti)?(\s*Super)?\b/gi)]
    .map((model) => `${model[1]}${model[2] ? ' ti' : ''}${model[3] ? ' super' : ''}`)
    .find((name) => name in NVIDIA);
  const known = key ? NVIDIA[key] : undefined;
  const vramGb = gigabytes(gpu) ?? known?.[0] ?? null;
  const slowGb = Math.max(ramGb - SYSTEM_RESERVE_GB, 0);
  if (gpu && vramGb) {
    return {
      id: device.id,
      name: device.name,
      // Only a GeForce from the table is named RTX; anything else keeps its own spec text.
      summary: `${known ? `RTX ${key!.replace(/\b\w/g, (c) => c.toUpperCase())}` : gpu} · ${vramGb} GB VRAM + ${ramGb} GB RAM`,
      kind: 'discrete',
      ramGb,
      vramGb,
      fastGb: Math.max(vramGb - VRAM_RESERVE_GB, 0),
      slowGb,
      fastBandwidth: known?.[1] ?? null,
      slowBandwidth: ram ? ramBandwidth(ram) : null,
    };
  }

  return {
    id: device.id,
    name: device.name,
    summary: `${gpu ? 'GPU memory not listed' : 'CPU only'} · ${ramGb} GB RAM`,
    kind: 'cpu',
    ramGb,
    vramGb: null,
    fastGb: 0,
    slowGb,
    fastBandwidth: null,
    slowBandwidth: ram ? ramBandwidth(ram) : null,
  };
}

/** Weights at `bits`, plus headroom, in GB. */
export function memoryNeededGb(paramsB: number, bits: number): number {
  const weights = (paramsB * bits) / 8;
  return round1(weights + overheadGb(weights));
}

export type Verdict = 'great' | 'usable' | 'slow' | 'fits' | 'no';

export interface Fit {
  quant: Quant | null;
  /** `gpu`: all in fast memory. `split`: spills into system RAM. `cpu`: system RAM only. */
  placement: 'gpu' | 'split' | 'cpu' | null;
  needGb: number;
  tokensPerSecond: number | null;
  verdict: Verdict;
}

const verdictFor = (tps: number | null): Verdict =>
  tps === null ? 'fits' : tps >= GREAT_TOKENS_PER_SECOND ? 'great' : tps >= USABLE_TOKENS_PER_SECOND ? 'usable' : 'slow';

/**
 * The best way `machine` can run a model of `totalB` billion weights, of
 * which `activeB` are read per token (all of them for a dense model, null when
 * a mixture of experts does not say, which leaves the speed unknown).
 *
 * Highest precision that fits in fast memory at a usable speed; failing that,
 * the fastest precision that fits there; failing that, 4-bit spilling into
 * system RAM. Speed is bandwidth over the active weights' bytes. A spilled
 * model's reads are split in proportion to where its weights sit, which
 * undersells mixture-of-experts runners that pin the shared layers to the GPU.
 */
export function fitModel(machine: Machine, totalB: number, activeB: number | null = totalB): Fit {
  const speed = (bits: number, fastShare: number): number | null => {
    if (activeB === null) return null;
    const gbPerToken = (activeB * bits) / 8;
    const slowShare = 1 - fastShare;
    if ((fastShare > 0 && !machine.fastBandwidth) || (slowShare > 0 && !machine.slowBandwidth)) return null;
    const seconds = (fastShare ? (gbPerToken * fastShare) / machine.fastBandwidth! : 0)
      + (slowShare ? (gbPerToken * slowShare) / machine.slowBandwidth! : 0);
    return Math.round((BANDWIDTH_EFFICIENCY / seconds) * 10) / 10;
  };

  const inFast = QUANTS
    .map((quant) => ({ quant, needGb: memoryNeededGb(totalB, quant.bits) }))
    .filter(({ needGb }) => needGb <= machine.fastGb)
    .map((option) => ({ ...option, tps: speed(option.quant.bits, 1) }));
  const pick = inFast.find(({ tps }) => tps === null || tps >= USABLE_TOKENS_PER_SECOND) ?? inFast.at(-1);
  if (pick) {
    return { quant: pick.quant, placement: 'gpu', needGb: pick.needGb, tokensPerSecond: pick.tps, verdict: verdictFor(pick.tps) };
  }

  const needGb = memoryNeededGb(totalB, Q4.bits);
  if (machine.slowGb > 0 && needGb <= machine.fastGb + machine.slowGb) {
    const fastShare = Math.min(machine.fastGb / needGb, 1);
    const tps = speed(Q4.bits, fastShare);
    // With the GPU's bandwidth unknown, the RAM share alone caps the speed; a cap under usable is enough to say slow.
    const ceiling = tps === null && activeB !== null && machine.slowBandwidth
      ? (BANDWIDTH_EFFICIENCY * machine.slowBandwidth) / (((activeB * Q4.bits) / 8) * (1 - fastShare))
      : null;
    return {
      quant: Q4,
      placement: machine.fastGb > 0 ? 'split' : 'cpu',
      needGb,
      tokensPerSecond: tps,
      verdict: ceiling !== null && ceiling < USABLE_TOKENS_PER_SECOND ? 'slow' : verdictFor(tps),
    };
  }
  return { quant: null, placement: null, needGb, tokensPerSecond: null, verdict: 'no' };
}

/** The largest dense model, in billions, that fits in fast memory at 4-bit. */
export function largestAtFullSpeedB(machine: Machine): number {
  const weights = (machine.fastGb - 1) / 1.1;
  return weights > 0 ? Math.floor((weights * 8) / Q4.bits) : 0;
}
