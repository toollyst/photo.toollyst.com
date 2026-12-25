import { BLUR_TOOL, type Step, showsThrough } from '@photo/doc';
import {
  isStepLocked,
  isStepOn,
  msg,
  takeTool,
  usePhotoStore,
} from '@photo/editor';

/*
 * The blur layer, for the tools that are about it, its part of the column
 * and the Add sheet: which way it blurs, and the tool each way is placed
 * on the photo with.
 */

/** The tools of the ways a blur is placed on the photo by presses. */
export const BLUR_FOCUS = 'blur-focus';
export const BLUR_PINS = 'blur-pins';
export const BLUR_LINES = 'blur-lines';
export const BLUR_BRUSH = 'blur-brush';

/** What is in hand once a blur of a way is put on: what comes next is a press. */
const FIRST: Readonly<Record<string, string>> = {
  depth: BLUR_FOCUS,
  field: BLUR_PINS,
  path: BLUR_LINES,
};

/** The ways to blur by what each is for, in the order they are picked from: every one once (test/blur-methods.test.ts). */
export const METHOD_GROUPS: readonly {
  id: string;
  /** In English. */
  name: string;
  methods: readonly string[];
}[] = [
  {
    id: 'focus',
    name: msg('Focus'),
    methods: ['depth', 'tilt-shift', 'iris', 'field'],
  },
  {
    id: 'movement',
    name: msg('Movement'),
    methods: ['motion', 'path', 'spin', 'zoom'],
  },
  {
    id: 'even',
    name: msg('Even'),
    methods: ['gaussian', 'lens', 'box', 'average'],
  },
  {
    id: 'smooth',
    name: msg('Smooth, edges kept'),
    methods: ['surface', 'smart'],
  },
];

/** All of them, in that order. */
export const BLUR_METHODS = METHOD_GROUPS.flatMap(({ methods }) => methods);

export const methodOf = (step: Step) =>
  String(step.values.method ?? 'gaussian');

/** The blur selected on a photo, of a way, while it can be worked on there. */
export function placedBlur(photoId: string, method: string): Step | null {
  const photo = usePhotoStore.getState().photos[photoId];
  const { selection } = photo ?? {};
  if (!photo || selection?.kind !== 'step') return null;
  const step = photo.steps.find(({ id }) => id === selection.stepId);
  return step?.toolId === BLUR_TOOL &&
    methodOf(step) === method &&
    isStepOn(photo, step) &&
    !isStepLocked(photo, step) &&
    // On a smart object it is drawn on that layer's own canvas.
    !showsThrough(photo, step)
    ? step
    : null;
}

/** Takes the tool a blur just put on is placed with, if its way has one. */
export function takeFirstTool(photoId: string, method: string) {
  const tool = FIRST[method];
  if (tool && placedBlur(photoId, method)) takeTool(photoId, tool);
}
