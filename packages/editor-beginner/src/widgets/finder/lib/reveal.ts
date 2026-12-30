/** How long (ms) a part may take to be drawn, its column or a phone's sheet opening for it; `other` is taken after the first of it. */
const LONGEST = 1500;
const OTHER_AFTER = 300;
const FINGER = '(pointer: coarse)';

/** Something with a hand in it: a number before the slider beside it. */
const HANDLES = 'input:not([type="range"]), select, textarea';
const ANY = `${HANDLES}, button, [role="slider"], input`;

/** Looks for a part on the page. */
export type Find = () => Element | null | undefined | '';

/** Keeps up with the last one asked for alone. */
let asked = 0;

/**
 * Brings a part that is about to be drawn into view and the keyboard to it:
 * a number is ready to be typed over. Under a finger the keyboard stays
 * down. `find` is asked a frame at a time until it is there; `other`, when
 * it never comes (a value that shows only with another).
 */
export function reveal(
  find: Find,
  {
    other,
    focus = true,
    missed,
  }: {
    other?: Find;
    focus?: boolean;
    /** It never came. */
    missed?: () => void;
  } = {},
) {
  asked += 1;
  const mine = asked;
  const since = performance.now();
  const look = () => {
    if (mine !== asked) return;
    const waited = performance.now() - since;
    const found = find() || (waited > OTHER_AFTER ? other?.() : null);
    if (!(found instanceof HTMLElement)) {
      if (waited < LONGEST) requestAnimationFrame(look);
      else missed?.();
      return;
    }
    found.scrollIntoView({ block: 'center' });
    if (!focus || window.matchMedia(FINGER).matches) return;
    const control = found.matches(ANY)
      ? found
      : (found.querySelector<HTMLElement>(HANDLES) ??
        found.querySelector<HTMLElement>(ANY));
    control?.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
    if (control instanceof HTMLInputElement) control.select();
  };
  requestAnimationFrame(look);
}

/** The control of a value, by what its id ends in, within what `within` marks. */
export const controlEnding = (ending: string) =>
  [
    ...document.querySelectorAll<HTMLElement>(`[id$="-${CSS.escape(ending)}"]`),
  ].find((element) => element.offsetParent !== null);
