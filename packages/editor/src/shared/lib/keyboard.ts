/** True when the event target is a text field, so shortcuts should not fire. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.matches(
    'input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, select',
  );
}

/** Fields the app itself moved the keyboard to, until something is typed. */
const untyped = new WeakSet<EventTarget>();

/**
 * Moves the keyboard to a field after an edit of the photo made beside it
 * (its reset): until something is typed there, the field has nothing of its
 * own to undo, and Undo is the photo's.
 */
export function focusAfterEdit(field: HTMLElement) {
  field.focus();
  untyped.add(field);
  field.addEventListener('input', () => untyped.delete(field), { once: true });
}

/** True when Undo and Redo are the text field's own, not the photo's. */
export const undoesItself = (target: EventTarget | null) =>
  isTypingTarget(target) && !(target && untyped.has(target));

export const isModKey = (event: KeyboardEvent) =>
  event.metaKey || event.ctrlKey;

/**
 * True while a modal dialog (Settings, New canvas, a confirm) covers the
 * studio: the dialog marks everything outside it hidden (`aria-hidden`, or
 * says `aria-modal`), and keys must not change the photo the person can't
 * see.
 */
export function behindModal(
  page: Pick<ParentNode, 'querySelector'> = document,
): boolean {
  if (page.querySelector('[aria-modal="true"]')) return true;
  const studio = page.querySelector('[data-studio]');
  return !!studio?.closest('[aria-hidden="true"], [inert]');
}
