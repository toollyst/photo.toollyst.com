/** Frames a part may take to be drawn, its column or a phone's sheet opening for it. */
const FRAMES = 90;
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
  { other, focus = true }: { other?: Find; focus?: boolean } = {},
) {
  asked += 1;
  const mine = asked;
  let left = FRAMES;
  const look = () => {
    if (mine !== asked) return;
    const found = find() || (left < FRAMES - 20 ? other?.() : null);
    if (!(found instanceof HTMLElement)) {
      left -= 1;
      if (left) requestAnimationFrame(look);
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
