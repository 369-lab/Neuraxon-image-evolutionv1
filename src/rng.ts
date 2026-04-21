let rng: () => number = Math.random;

export function setSeed(seed: number | null): void {
  if (seed === null) {
    rng = Math.random;
    return;
  }
  let s = seed >>> 0;
  rng = () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rand = (): number => rng();

export const randInt = (min: number, max: number): number =>
  Math.floor(rand() * (max - min + 1)) + min;

export const randFloat = (min: number, max: number): number =>
  rand() * (max - min) + min;

export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)];

export const chance = (p: number): boolean => rand() < p;

export function gauss(mean: number, stdev: number): number {
  const u = 1 - rand();
  const v = rand();
  const z = Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  return z * stdev + mean;
}
