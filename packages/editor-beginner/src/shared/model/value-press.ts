import { followSlider } from '@photo/editor';
import { create } from 'zustand';

/**
 * A press on a slider of the values, while it lasts: `reach` when it is how
 * far a color reaches that is dragged. A slider is followed by its own; what
 * is dragged any other way (a wheel, a curve, the photo) says so itself
 * (`useTools`' `following`).
 */
export const useValuePress = create<{ on: 'reach' | 'other' | null }>(() => ({
  on: null,
}));

/** Counts the drags of a value: each is one undo, however long it rests. */
let presses = 0;
useValuePress.subscribe(({ on }, before) => {
  if (on && !before.on) presses += 1;
});

/** The drag of a value on now, by a name of its own; undefined when none is. */
export const pressName = (): string | undefined =>
  useValuePress.getState().on ? `values:${presses}` : undefined;

/** On what holds a slider that moves how far a color reaches. */
export const REACH_SLIDER = { 'data-moves-reach': '' } as const;

/** Heard in one place, where the values are. */
export function pressedValue(event: {
  target: EventTarget;
  button: number;
  pointerId: number;
}) {
  const slider =
    event.button === 0 &&
    event.target instanceof Element &&
    event.target.closest('[data-slot="slider"]');
  if (!slider) return;
  const { pointerId } = event;
  followSlider(pointerId);
  useValuePress.setState({
    on: slider.closest('[data-moves-reach]') ? 'reach' : 'other',
  });
  const end = (up: PointerEvent) => {
    if (up.pointerId !== pointerId) return;
    window.removeEventListener('pointerup', end, true);
    window.removeEventListener('pointercancel', end, true);
    useValuePress.setState({ on: null });
  };
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
}
