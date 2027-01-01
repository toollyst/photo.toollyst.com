import { type StageView, useStageView } from '@photo/editor';

const WHOLE: StageView = { zoom: null, center: { x: 0.5, y: 0.5 } };

/** Whichever of the two is zoomed, moved or turned, the other goes along: at once, so both are drawn in one frame. Ends with what is returned. */
export function goTogether(one: string, other: string): () => void {
  const { set, views } = useStageView.getState();
  let led = false;
  set(other, views[one] ?? WHOLE);
  return useStageView.subscribe((now, before) => {
    if (led) return;
    for (const [from, to] of [
      [one, other],
      [other, one],
    ]) {
      if (now.views[from] === before.views[from]) continue;
      led = true;
      set(to, now.views[from] ?? WHOLE);
      led = false;
      return;
    }
  });
}
