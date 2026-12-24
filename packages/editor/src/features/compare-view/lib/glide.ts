import type { StageBox } from './view';

/** How long the picture takes to where a sheet leaves it, as long as the sheet. */
const GLIDE_MS = 250;

/** Whether the person sees motion now, and wants any. */
export const canGlide = () =>
  !document.hidden &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where an element is seen now, on its way somewhere maybe, in its stage's px. */
export function seenAt(element: HTMLElement): StageBox {
  const stage = element.offsetParent?.getBoundingClientRect();
  const { left, top, width, height } = element.getBoundingClientRect();
  return {
    left: left - (stage?.left ?? 0),
    top: top - (stage?.top ?? 0),
    width,
    height,
  };
}

const apart = (one: number, other: number) => Math.abs(one - other) > 0.5;

/**
 * Moves an element laid out at `laid` from one place to another by transform
 * alone, and leaves it there until the motion is cancelled. Null when the
 * two are the same to the eye. While its size changes it says so
 * (`data-gliding`): what is written over it would change size with it.
 */
export function glide(
  element: HTMLElement,
  laid: StageBox,
  from: StageBox,
  to: StageBox,
): Animation | null {
  const resized = apart(from.width, to.width);
  if (!resized && !apart(from.left, to.left) && !apart(from.top, to.top)) {
    return null;
  }
  const at = ({ left, top, width }: StageBox) =>
    `translate(${left - laid.left}px, ${top - laid.top}px) scale(${width / laid.width})`;
  const motion = element.animate(
    { transform: [at(from), at(to)], transformOrigin: ['0 0', '0 0'] },
    {
      duration: GLIDE_MS,
      easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
      fill: 'forwards',
    },
  );
  element.toggleAttribute('data-gliding', resized);
  const over = () => {
    // Not when another took over from it.
    if (!element.getAnimations().length) {
      element.removeAttribute('data-gliding');
    }
  };
  motion.oncancel = over;
  return motion;
}
