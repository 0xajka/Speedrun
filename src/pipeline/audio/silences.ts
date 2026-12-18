export const ENVELOPE_RATE = 16000;
const HOP_SEC = 0.005;
const MIN_PAUSE_SEC = 0.14;
const QUIET_FRACTION = 0.05;
const LOUD_PERCENTILE = 0.95;

export type Silence = readonly [start: number, end: number];

export function rmsEnvelope(samples: Int16Array, rate = ENVELOPE_RATE): Float64Array {
  const hop = Math.trunc(HOP_SEC * rate);
  const frames = Math.max(0, Math.trunc(samples.length / hop) - 1);
  const window = 2 * hop;
  const env = new Float64Array(frames);
  let previous = hopEnergy(samples, 0, hop);
  for (let k = 0; k < frames; k += 1) {
    const current = hopEnergy(samples, (k + 1) * hop, hop);
    env[k] = Math.sqrt((previous + current) / window);
    previous = current;
  }
  return env;
}

function hopEnergy(samples: Int16Array, from: number, hop: number): number {
  let sum = 0;
  for (let i = from; i < from + hop; i += 1) {
    const v = samples[i] ?? 0;
    sum += v * v;
  }
  return sum;
}

export function findSilences(env: Float64Array): Silence[] {
  const n = env.length;
  if (n === 0) return [];
  const sorted = Float64Array.from(env).sort();
  const threshold = QUIET_FRACTION * (sorted[Math.trunc(n * LOUD_PERCENTILE)] ?? 0);
  const out: Silence[] = [];
  let k = 0;
  while (k < n) {
    if ((env[k] ?? 0) <= threshold) {
      let j = k;
      while (j < n && (env[j] ?? 0) <= threshold) j += 1;
      if ((j - k) * HOP_SEC >= MIN_PAUSE_SEC || k === 0 || j === n) {
        out.push([k * HOP_SEC, j * HOP_SEC]);
      }
      k = j;
    } else k += 1;
  }
  return out;
}
