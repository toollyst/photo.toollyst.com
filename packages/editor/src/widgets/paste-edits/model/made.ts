import {
  type DevelopOn,
  depthFocusFlow,
  type Edit,
  type Flow,
  isFlowProblem,
  isUnfocused,
  matchExposureFlow,
  type PhotoDocument,
  type PhotoPorts,
  putSettings,
  rawStep,
  type SyncPart,
  settleOn,
} from '@photo/doc';
import type { Size } from '@photo/engine';

import type { Edits } from './edits';

/** How edits are put on photos. */
export type PasteHow = {
  /** The parts that go. */
  parts: readonly SyncPart[];
  /** %: 100 is as they are, 0 nothing, 200 twice as far. */
  amount: number;
  /** How bright each comes out, whatever its exposure (doc's `photoLight`); null: as the exposure says. */
  light: number | null;
};

/** What of the window working it out takes. */
export type PastePorts = Pick<PhotoPorts, 'measure' | 'cameraData' | 'answer'>;

const LIGHT: ReadonlySet<SyncPart> = new Set(['tone', 'white-balance']);

/** Whether they set what a camera RAW has on its camera's data. */
export const setsLight = ({ parts, light }: PasteHow) =>
  light !== null || parts.some((part) => LIGHT.has(part));

/** Whether each photo has to be looked at for them: how bright it is, what is in focus. */
export const looksAt = (edits: Edits, how: PasteHow) =>
  how.light !== null ||
  edits.document.steps.some((step) =>
    isUnfocused({ ...step, values: { method: step.values.method } }),
  );

/**
 * A photo's document with edits on it, worked out on that photo: the very
 * one when they change nothing. The same for what is shown before and what
 * is kept.
 */
export async function madeOn(
  target: PhotoDocument,
  edits: Edits,
  { parts, amount, light }: PasteHow,
  { on, size, ports }: { on: DevelopOn; size: Size; ports?: PastePorts },
): Promise<PhotoDocument> {
  const settled = (now: PhotoDocument, edit: Edit<unknown> | null) =>
    edit ? settleOn(now, edit, size) : now;
  const flowed = async (now: PhotoDocument, flow: Promise<Flow<unknown>>) => {
    const made = await flow;
    return isFlowProblem(made) ? now : settled(now, made.make(now, []));
  };
  const put = putSettings(target, edits.document, parts, edits.name, {
    amount,
    on,
    size,
  });
  let next = settled(target, put);
  if (!ports) return next;
  // What each photo's own look says: where it is in focus, how bright it is.
  for (const { id } of next.steps.filter(isUnfocused)) {
    if (target.steps.some((step) => step.id === id && isUnfocused(step))) {
      continue;
    }
    next = await flowed(next, depthFocusFlow(next, id, null, ports));
  }
  if (light !== null && amount) {
    next = await flowed(next, matchExposureFlow(next, light, ports));
  }
  return next;
}

/** What a photo's light is set on while nothing of it was read. */
export const plainOn = (document: PhotoDocument): DevelopOn => ({
  raw: !!rawStep(document),
  linear: null,
});
