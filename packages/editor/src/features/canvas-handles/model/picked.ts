import type { PathData } from '@photo/engine';
import { create } from 'zustand';

import { type PathPlace, pointAt } from '../lib/path-points';

/** What is looked at of what a layer draws on the photo: a pin, a point of its lines. */
type Picked = {
  /** Its ring stands out, and the column shows its amount. */
  pin: { stepId: string; index: number } | null;
  /** It is filled, and the tool's buttons are about it. */
  point: { stepId: string; at: PathPlace } | null;
};

const usePicked = create<Picked>(() => ({ pin: null, point: null }));

export const pickPin = (stepId: string, index: number) =>
  usePicked.setState({ pin: { stepId, index } });

/** Which of a layer's `count` pins is looked at: the last picked, else the last put there. */
export const usePickedPin = (stepId: string, count: number) =>
  usePicked(({ pin }) =>
    pin?.stepId === stepId && pin.index < count ? pin.index : count - 1,
  );

export const pickPoint = (stepId: string, at: PathPlace) =>
  usePicked.setState({ point: { stepId, at } });

/** The point looked at of a layer's lines; none until one is picked, or once it is gone. */
export const usePickedPoint = (stepId: string, path: PathData) =>
  usePicked(({ point }) =>
    point?.stepId === stepId && pointAt(path, point.at) ? point.at : null,
  );
