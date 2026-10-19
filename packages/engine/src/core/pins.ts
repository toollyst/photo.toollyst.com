/*
 * Places on the picture, each with an amount: Field Blur's pins. Pure.
 */

/** A Field Blur pin: a place (0–1 of the picture) and its blur there (0–100 %). */
export type FieldPin = { x: number; y: number; blur: number };

export const MAX_PINS = 16;

/** Pins as the prop keeps them: in the picture, blur 0–100, at most `MAX_PINS`. */
export function normalizePins(value: readonly unknown[]): FieldPin[] {
  const out: FieldPin[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { x, y, blur } = item as Record<string, unknown>;
    if (![x, y, blur].every((n) => typeof n === 'number' && Number.isFinite(n)))
      continue;
    const round = (n: number) => Math.round(n * 10000) / 10000;
    out.push({
      x: round(Math.min(1, Math.max(0, x as number))),
      y: round(Math.min(1, Math.max(0, y as number))),
      blur: Math.round(Math.min(100, Math.max(0, blur as number))),
    });
    if (out.length === MAX_PINS) break;
  }
  return out;
}
