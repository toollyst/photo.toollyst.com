import {
  type DevelopOn,
  depthFocusFlow,
  dustFlow,
  dustStep,
  type Edit,
  type Flow,
  isFlowProblem,
  isUnfocused,
  matchExposureFlow,
  type PhotoDocument,
  putSettings,
  rawStep,
  type SyncPart,
  settleOn,
} from '@photo/doc';
import type { Size } from '@photo/engine';

import type { Edits } from './edits';
import type { MakePorts, Making } from './making';

/** How edits are put on photos. */
export type PasteHow = {
  /** The parts that go. */
  parts: readonly SyncPart[];
  /** %: 100 is as they are, 0 nothing, 200 twice as far. */
  amount: number;
  /** How bright each comes out, whatever its exposure (doc's `photoLight`); null: as the exposure says. */
  light: number | null;
};

const LIGHT: ReadonlySet<SyncPart> = new Set(['tone', 'white-balance']);

/** Whether they set what a camera RAW has on its camera's data. */
const setsLight = ({ parts, light }: PasteHow) =>
  light !== null || parts.some((part) => LIGHT.has(part));

/** Whether each photo has to be looked at for them: how bright it is, what is in focus. */
const looksAt = (edits: Edits, how: PasteHow) =>
  how.light !== null ||
  edits.document.steps.some((step) =>
    isUnfocused({ ...step, values: { method: step.values.method } }),
  ) ||
  (how.parts.includes('retouch') && !!dustStep(edits.document));

/**
 * A photo's document with edits on it, worked out on that photo: the very
 * one when they change nothing. The same for what is shown before and what
 * is kept.
 */
async function madeOn(
  target: PhotoDocument,
  edits: Edits,
  { parts, amount, light }: PasteHow,
  { on, size, ports }: { on: DevelopOn; size: Size; ports?: MakePorts },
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
  // And where it shows dust: healed there, not where the other photo did.
  const dust = dustStep(next);
  if (dust && parts.includes('retouch') && dustStep(edits.document)) {
    next = await flowed(next, dustFlow(next, ports));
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

/** One photo's edits, or a preset's, put on photos so. */
export const pasteMaking = (edits: Edits, how: PasteHow): Making => {
  const looks = looksAt(edits, how);
  return {
    label: edits.photoId
      ? `Paste edits from ${edits.name}`
      : `Preset ${edits.name}`,
    looks,
    light: setsLight(how),
    keep: edits.keep,
    make: async (target, { on, size, look }) => ({
      document: await madeOn(target, edits, how, {
        on,
        size,
        ports: looks ? look?.ports : undefined,
      }),
    }),
  };
};
