/*
 * What one instance draws differently from its original (Illustrator's
 * dynamic symbols): for a part of the original (a step's id), values that
 * replace that part's own, a fill, a stroke, an opacity. The original
 * stays live: whatever an instance doesn't set follows it. Plain data.
 */

/** A part of the original and the values this instance gives it. */
export type InstanceOverride = {
  /** The step of the original this changes. */
  id: string;
  /** Its values here, by name (a step's own names: fill, stroke …). */
  values: Record<string, unknown>;
};

/**
 * Overrides as kept: a part once (the last says), with at least one value,
 * each value plain data. As many parts and values as the original has: an
 * original may have every layer a document holds.
 */
export function normalizeInstanceOverrides(value: unknown): InstanceOverride[] {
  if (!Array.isArray(value)) return [];
  const byId = new Map<string, Record<string, unknown>>();
  for (const each of value) {
    if (typeof each !== 'object' || each === null) continue;
    const { id, values } = each as Record<string, unknown>;
    if (typeof id !== 'string' || !id || id.length > 64) continue;
    if (typeof values !== 'object' || values === null) continue;
    if (Array.isArray(values)) continue;
    const kept: Record<string, unknown> = {};
    for (const [key, set] of Object.entries(values)) {
      if (key.length > 40 || set === undefined || set === null) continue;
      if (typeof set === 'function') continue;
      kept[key] = set;
    }
    if (!Object.keys(kept).length) continue;
    byId.delete(id);
    byId.set(id, kept);
  }
  return [...byId].map(([id, values]) => ({ id, values }));
}
