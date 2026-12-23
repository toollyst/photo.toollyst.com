import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  behindModal,
  focusAfterEdit,
  isTypingTarget,
  undoesItself,
} from '../../src/shared/lib/keyboard';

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

describe('Undo in a text field (S-03)', () => {
  /** A number box, as far as these read it. */
  class Field extends EventTarget {
    isContentEditable = false;
    matches = () => true;
    focus = vi.fn();
  }
  afterEach(() => vi.unstubAllGlobals());

  it('is the field’s own, but the photo’s where a reset put the keyboard, until something is typed', () => {
    vi.stubGlobal('HTMLElement', Field);
    const box = new Field();
    expect(undoesItself(box)).toBe(true);
    focusAfterEdit(box as never);
    expect(box.focus).toHaveBeenCalled();
    expect(undoesItself(box)).toBe(false);
    // Every other key is still the field's.
    expect(isTypingTarget(box)).toBe(true);
    box.dispatchEvent(new Event('input'));
    expect(undoesItself(box)).toBe(true);
    expect(undoesItself(null)).toBe(false);
  });
});
