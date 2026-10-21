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

/** The most parts an instance changes. */
export const MAX_INSTANCE_OVERRIDES = 64;

/** The most values one part takes. */
const MAX_VALUES = 64;

/** The longest a part's values may be, written out. */
const MAX_LENGTH = 20_000;

/**
 * Overrides as kept: a part once (the last says), with at least one value,
 * each value plain data, no more than the most.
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
    for (const [key, set] of Object.entries(values).slice(0, MAX_VALUES)) {
      if (key.length > 40 || set === undefined || set === null) continue;
      if (typeof set === 'function') continue;
      kept[key] = set;
    }
    if (!Object.keys(kept).length) continue;
    if (JSON.stringify(kept).length > MAX_LENGTH) continue;
    byId.delete(id);
    byId.set(id, kept);
  }
  return [...byId]
    .slice(-MAX_INSTANCE_OVERRIDES)
    .map(([id, values]) => ({ id, values }));
}
