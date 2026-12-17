/** mulberry32 over a serializable state field, so GameState stays plain JSON. */
export function nextFloat(s: { rngState: number }): number {
  s.rngState = (s.rngState + 0x6d2b79f5) >>> 0;
  let t = s.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function shuffle<T>(arr: T[], s: { rngState: number }): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextFloat(s) * (i + 1));
    const a = arr[i] as T;
    arr[i] = arr[j] as T;
    arr[j] = a;
  }
}
