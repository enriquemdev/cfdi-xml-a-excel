/** Redondeo a centavos, tolerante al error binario (1.005 → 1.01). */
export function round2(n: number): number {
  const r = (Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON) * 100 + 1e-7)) / 100;
  return r === 0 ? 0 : r;
}
