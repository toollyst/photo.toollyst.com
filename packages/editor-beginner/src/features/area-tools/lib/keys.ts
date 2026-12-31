import type { AreaChange } from '@photo/doc';

import type { Held } from '../../../shared/lib/stage/drag-on-stage';

/*
 * What ⇧ and ⌥ mean while an area is drawn: one rule for every tool. Held
 * as the first press comes, with something selected, they say how the new
 * shape changes it (add, take away, cross); let go of and pressed again,
 * or with nothing selected, they shape it (square, from its middle, 45°,
 * straight).
 */

export type { Held };

/** How the keys held combine a shape with what is selected; null when none is. */
export const changeByKeys = ({ shift, alt }: Held): AreaChange | null =>
  shift && alt ? 'intersect' : shift ? 'add' : alt ? 'subtract' : null;

/** The keys that already said how to combine, until each is let go of. */
export class KeysHeld {
  private spent: Held = { shift: false, alt: false };

  /** The first press of a shape: the keys held then say how it combines, when something is selected. */
  press(keys: Held, selected: boolean): AreaChange | null {
    this.spent = selected ? { ...keys } : { shift: false, alt: false };
    return selected ? changeByKeys(keys) : null;
  }

  /** What the keys held now shape. */
  shaping(keys: Held): Held {
    this.spent = {
      shift: this.spent.shift && keys.shift,
      alt: this.spent.alt && keys.alt,
    };
    return {
      shift: keys.shift && !this.spent.shift,
      alt: keys.alt && !this.spent.alt,
    };
  }
}
