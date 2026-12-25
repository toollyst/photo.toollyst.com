/*
 * Places on the picture, each with an amount: Field Blur's pins. Pure.
 */

/** A Field Blur pin: a place (0–1 of the picture, or off it) and its blur there (0–100 %). */
export type FieldPin = { x: number; y: number; blur: number };

/** Pins as the prop keeps them: anywhere, as a crop leaves one off the picture, blur 0–100, every one (Photoshop has no most). */
export function normalizePins(value: readonly unknown[]): FieldPin[] {
  const out: FieldPin[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { x, y, blur } = item as Record<string, unknown>;
    if (![x, y, blur].every((n) => typeof n === 'number' && Number.isFinite(n)))
      continue;
    const round = (n: number) => Math.round(n * 1e6) / 1e6;
    out.push({
      x: round(x as number),
      y: round(y as number),
      blur: Math.round(Math.min(100, Math.max(0, blur as number))),
    });
  }
  return out;
}
