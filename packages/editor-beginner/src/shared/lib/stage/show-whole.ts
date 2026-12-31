/** Room under what is shown, in px: it is not cut at the edge. */
const UNDER = 12;

/**
 * Scrolls the column's values (a phone's sheet) so that all of `box` shows:
 * by the least there is to go when its top is in view, else its group's
 * name first, where both fit. Nothing round them scrolls: a sheet still on
 * its way up would take the page with it.
 */
export function showWhole(box: HTMLElement) {
  const scroller = box.closest<HTMLElement>('[data-bar]');
  if (!scroller) return;
  const outer = scroller.getBoundingClientRect();
  const { top, bottom } = box.getBoundingClientRect();
  // Under what stays on top of the values.
  const start =
    outer.top +
    (Number.parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0);
  const past = bottom + UNDER - outer.bottom;
  const near = top >= start && top < outer.bottom;
  if (near && past <= 0) return;
  const group = box.closest('section')?.getBoundingClientRect().top ?? top;
  const by = near ? past : Math.max(group - start, past);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  scroller.scrollBy({
    top: Math.min(by, top - start),
    behavior: near && !calm ? 'smooth' : 'instant',
  });
}
