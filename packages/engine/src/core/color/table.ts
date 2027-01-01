/** A color of a table: as it is kept, and as it is drawn when that is another, or clear. */
export type TableColor = { color: string; as?: string };

const HEX = /^#[0-9a-f]{6}$/i;
const hexOf = (value: unknown) =>
  typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : null;

/** What is a color of `value`, each once, no more than `most`. */
export function normalizeTable(
  value: readonly unknown[],
  most: number,
): TableColor[] {
  const table = new Map<string, TableColor>();
  for (const each of value) {
    if (table.size >= most) break;
    const { color: kept, as: drawn } = (
      typeof each === 'string' ? { color: each } : (each ?? {})
    ) as { color?: unknown; as?: unknown };
    const color = hexOf(kept);
    if (!color || table.has(color)) continue;
    const as = drawn === 'transparent' ? 'transparent' : hexOf(drawn);
    table.set(color, { color, ...(as && as !== color ? { as } : {}) });
  }
  return [...table.values()];
}
