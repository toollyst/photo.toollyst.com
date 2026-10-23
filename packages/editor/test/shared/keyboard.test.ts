import { describe, expect, it } from 'vitest';

import { behindModal } from '../../src/shared/lib/keyboard';

/** A page as `behindModal` reads it: what each selector finds. */
const page = (found: {
  modal?: boolean;
  /** Where the studio is: hidden behind a dialog, or not. */
  studio?: 'shown' | 'hidden' | null;
}) => ({
  querySelector: (selector: string) => {
    if (selector === '[aria-modal="true"]') return found.modal ? {} : null;
    if (selector === '[data-studio]') {
      if (!found.studio) return null;
      return {
        closest: () => (found.studio === 'hidden' ? {} : null),
      };
    }
    return null;
  },
});

describe('keys under a modal dialog (RT-113)', () => {
  it('are the dialog’s while one hides the studio', () => {
    // A modal dialog marks everything outside it aria-hidden.
    expect(behindModal(page({ studio: 'hidden' }) as never)).toBe(true);
    expect(behindModal(page({ modal: true, studio: 'shown' }) as never)).toBe(
      true,
    );
  });

  it('reach the photo when nothing modal is open', () => {
    expect(behindModal(page({ studio: 'shown' }) as never)).toBe(false);
    expect(behindModal(page({ studio: null }) as never)).toBe(false);
  });
});
