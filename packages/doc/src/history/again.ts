import type { AutoPart } from './auto-settings';
import type { Bake } from './bake';
import type { Edit } from './edit';
import type { LensBy } from './lens-gathered';
import type { ProfileAmounts } from './lens-profile';

/*
 * What an edit asked of its photo, beside what came of it: Auto, a horizon
 * made level, layers made pixels. An action plays the asking on another
 * photo, not the first one's answer.
 */

export type Again =
  | { find: 'auto'; parts: readonly AutoPart[] }
  | { find: 'level' }
  | { find: 'perspective'; by: LensBy }
  | ({ find: 'lens' } & ProfileAmounts)
  | { find: 'bake'; bake: Bake };

/** An edit with what was asked of the photo for it; null: it was said, not found. */
export const foundBy = <R>(
  edit: Edit<R> | null,
  again: Again | null,
): Edit<R> | null => (edit && again ? { ...edit, again } : edit);
