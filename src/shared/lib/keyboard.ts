/** True when the event target is a text field, so shortcuts should not fire. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.matches(
    'input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]), textarea, select',
  );
}

export const isModKey = (event: KeyboardEvent) =>
  event.metaKey || event.ctrlKey;
