import type { FlatField, ProjectionKeeps } from '@photo/engine';

import type { Edit } from '../edit';
import type { AutoPart } from '../photo/auto-settings';
import type { FlatAmounts } from '../photo/flat-field';
import type { LensBy } from '../photo/lens-gathered';
import type { ProfileAmounts } from '../photo/lens-profile';
import type { Bake } from '../retouch/bake';

/*
 * What an edit asked of its photo, beside what came of it: Auto, a horizon
 * made level, layers made pixels. An action plays the asking on another
 * photo, not the first one's answer.
 */

export type Again =
  | { find: 'auto'; parts: readonly AutoPart[] }
  | { find: 'level' }
  | { find: 'perspective'; by: LensBy }
  | { find: 'edges'; keeps: ProjectionKeeps }
  | ({ find: 'lens' } & ProfileAmounts)
  | ({ find: 'flat'; field: FlatField } & FlatAmounts)
  /** Dust on the sensor: each photo's own shows elsewhere. */
  | { find: 'dust'; sensitivity: number }
  | { find: 'bake'; bake: Bake };

/** An edit with what was asked of the photo for it; null: it was said, not found. */
export const foundBy = <R>(
  edit: Edit<R> | null,
  again: Again | null,
): Edit<R> | null => (edit && again ? { ...edit, again } : edit);
