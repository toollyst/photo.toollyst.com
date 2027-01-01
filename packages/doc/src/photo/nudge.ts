import type { PhotoDocument } from '../document';
import { settle } from '../edit';
import { setToolProp } from '../edits';
import {
  type DevelopKey,
  type DevelopOn,
  setDevelopValues,
  toolOfValue,
} from './develop-values';
import { heldOwn } from './own';
import { ownValue } from './own-values';

/*
 * A photo's own values moved from where each is, not set: several photos,
 * each developed its own way, all a little brighter and still apart
 * (Lightroom's Quick Develop). Exposure goes in stops, whatever it is set
 * on; every other value in its own units.
 */

const PRESENCE_TOOL = 'layer:presence';
const PRESENCE = ['texture', 'clarity', 'dehaze'] as const;

/** A value that can be moved so. */
export type NudgeKey = DevelopKey | (typeof PRESENCE)[number];

/** In the order they are shown: light, color, presence. */
export const NUDGE_KEYS = [
  'exposure',
  'contrast',
  'highlights',
  'shadows',
  'whites',
  'blacks',
  'temperature',
  'tint',
  'vibrance',
  'saturation',
  ...PRESENCE,
] as const satisfies readonly NudgeKey[];

/** How far each is moved: exposure in stops, the others in units. */
export type Nudges = Partial<Record<NudgeKey, number>>;

/** How far one press moves a value: a little, and more. */
export const nudgeSteps = (key: NudgeKey): { little: number; more: number } =>
  key === 'exposure' ? { little: 1 / 3, more: 1 } : { little: 5, more: 20 };

const isPresence = (key: NudgeKey): key is (typeof PRESENCE)[number] =>
  (PRESENCE as readonly string[]).includes(key);

/** Adjust's exposure: units to a stop. */
const UNITS_A_STOP = 50;

/** As exact as is ever shown: thirds of a stop added up come to whole ones. */
const rounded = (value: number, by: number) => {
  // Never −0.
  const whole = Math.round(value) + 0;
  return Math.abs(value - whole) < 1.5 / by
    ? whole
    : Math.round(value * by) / by;
};

const within = (value: number, most: number) =>
  Math.max(-most, Math.min(most, value));

/**
 * A photo with values moved by `nudges`, each from where it is and no
 * further than it goes. One whose layer is hidden or locked stays. The very
 * photo when nothing moves.
 */
export function nudged(
  photo: PhotoDocument,
  nudges: Nudges,
  on: DevelopOn,
): PhotoDocument {
  const asked = (Object.entries(nudges) as [NudgeKey, number][]).filter(
    ([, by]) => by,
  );
  const toolOf = (key: NudgeKey) =>
    isPresence(key) ? PRESENCE_TOOL : toolOfValue(key, on.raw);
  const held = new Set(
    heldOwn(photo, [...new Set(asked.map(([key]) => toolOf(key)))]).map(
      ({ toolId }) => toolId,
    ),
  );
  const moved = asked
    .filter(([key]) => !held.has(toolOf(key)))
    .map(([key, by]): [NudgeKey, number] => {
      const now = Number(ownValue(photo, toolOf(key), key) ?? 0);
      if (key !== 'exposure') return [key, within(now + by, 100)];
      // Camera data has it in stops, Adjust in its units.
      return on.raw
        ? [key, rounded(within(now + by, 5), 100)]
        : [key, rounded(within(now + by * UNITS_A_STOP, 100), 10)];
    });
  const light = moved.filter(([key]) => !isPresence(key));
  const set = light.length
    ? setDevelopValues(photo, Object.fromEntries(light), on)
    : null;
  let next = set ? settle(photo, set) : photo;
  for (const [key, value] of moved) {
    if (!isPresence(key)) continue;
    if (Number(ownValue(next, PRESENCE_TOOL, key) ?? 0) === value) continue;
    const edit = setToolProp(next, {
      toolId: PRESENCE_TOOL,
      path: `layer.${key}`,
      value,
      others: [],
    });
    if (edit) next = settle(next, { ...edit, selection: photo.selection });
  }
  return next;
}
