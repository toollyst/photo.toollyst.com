import {
  COMMON_PIXEL_PROPS,
  getLayerSpec,
  type LayerData,
  MASK_PROPS,
  photoRefs,
  photoSideOf,
  type StepAnswer,
  type StepJob,
  sameData,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { jobsOf } from '../jobs';

/*
 * What a model looked at when it answered for a step (`ModelAnswer.look`),
 * as the document says it: the jobs of the steps that picture was made of.
 * Two documents in which those are the same show the model the same
 * picture, whatever else changed: the step's own strength, its mask's
 * feather, a layer above it, the photo under a layer that never looks
 * through to it. An answer kept with a work holds while this does, on any
 * device (`answers.ts`).
 *
 * Never less than what was looked at: where it is unsure (a layer that
 * reads others, or what is under its board), all that lies under counts.
 */

type Document = Pick<PhotoDocument, 'steps' | 'groups'>;
type Asked = Pick<StepAnswer, 'step' | 'look' | 'by'>;

/** A piece of what was looked at: a step as it is drawn, or part of one. */
type Part = Partial<Pick<StepJob, 'layers' | 'clips'>> & {
  [said: string]: unknown;
};

const jobsKnown = new WeakMap<
  Step[],
  { groups: PhotoDocument['groups']; jobs: StepJob[] }
>();

/** The document's steps as the worker runs them, made once. */
function jobsIn({ steps, groups }: Document): StepJob[] {
  const known = jobsKnown.get(steps);
  if (known?.groups === groups) return known.jobs;
  const jobs = jobsOf({ steps, groups });
  jobsKnown.set(steps, { groups, jobs });
  return jobs;
}

const shown = (jobs: readonly StepJob[]) => jobs.filter((job) => job.enabled);

/** The layers (boards) a job is on, from the outermost. */
const boardsOf = ({ board, boardFrom, nested = [] }: StepJob) =>
  board ? [{ board, boardFrom }, ...nested] : [];

/** Whether it is a layer's own step (its opacity, mask, style), not something on it. */
const isBoardStep = ({ layers }: StepJob) => layers[0]?.kind === 'board';

/** Whether a layer reads what is under the board it is on. */
function seesThrough({ kind, props }: LayerData): boolean {
  if (kind === 'board')
    return !!props.styleKnockout && props.styleKnockout !== 'none';
  const through = getLayerSpec(kind)?.seesThrough;
  return typeof through === 'function' ? through(props) : !!through;
}

/** Whether a job may: a layer it draws or clips by reads the photo where that one lies. */
const readsBelow = ({ layers, clips }: StepJob) =>
  Object.keys(clips ?? {}).length > 0 || layers.some(seesThrough);

/** What sizes the canvas under job `at`: its crops and turns, and what they are drawn on. */
function sizing(jobs: readonly StepJob[], at: number): StepJob[] {
  const before = shown(jobs.slice(0, at));
  const last = before.reduce(
    (found, { layers }, index) =>
      layers.some(({ kind }) => getLayerSpec(kind)?.role === 'geometry')
        ? index
        : found,
    -1,
  );
  return before.slice(0, last + 1);
}

/** Jobs in a row, and, for those drawn alone on a clear picture (a clip), what is under them in the photo. */
type Row = { jobs: readonly StepJob[]; around?: readonly StepJob[] };

/** What the job at `at` is drawn on. */
function under({ jobs, around }: Row, at: number, through = false): Part[] {
  const all = boardsOf(jobs[at]);
  // A layer's own step lays the layer on what is under it.
  const on = isBoardStep(jobs[at]) ? all.slice(0, -1) : all;
  const before = shown(jobs.slice(0, at));
  if (!on.length && !around) return before;
  /** The layer whose own step a job is, when it is one of those `at` is on: it is laid on after. */
  const isTheirs = (job: StepJob) => {
    const boards = boardsOf(job);
    return (
      isBoardStep(job) &&
      on[boards.length - 1]?.board === boards[boards.length - 1]?.board
    );
  };
  const inner = on[on.length - 1];
  const beside = before.filter(
    (job) =>
      !isTheirs(job) &&
      (!inner || boardsOf(job)[on.length - 1]?.board === inner.board),
  );
  const open =
    through || inner?.boardFrom === 'below' || beside.some(readsBelow);
  const size = around ? sizing(around, around.length) : sizing(jobs, at);
  return [
    { on },
    ...(open
      ? [...(around ?? []), ...before.filter((job) => !isTheirs(job))]
      : [...size, ...beside]),
  ];
}

/** What is not the drawing's own: how the engine lays it on. */
const LAID_ON = new Set([
  ...Object.keys(COMMON_PIXEL_PROPS),
  ...Object.keys(MASK_PROPS),
]);

/** What the job at `at` draws itself; a layer's own step, what is on the layer up to the step `to`. */
function own(row: Row, at: number, to?: string): Part[] | null {
  const { jobs, around } = row;
  const job = jobs[at];
  const [layer, more] = job.layers;
  if (!layer || more) return null;
  if (isBoardStep(job)) {
    const boards = boardsOf(job);
    const end = jobs.findIndex(({ id }) => id === to);
    const on = shown(jobs.slice(at + 1, end + 1));
    const isOn = (each: StepJob) =>
      boardsOf(each)[boards.length - 1]?.board ===
      boards[boards.length - 1].board;
    if (end < at || !on.every(isOn)) return null;
    const { placement, source } = layer.props;
    const from = boards[boards.length - 1].boardFrom;
    const open = from === 'below' || on.some(readsBelow);
    return [
      { from, placement, source },
      ...on,
      ...(open
        ? under(row, at, true)
        : sizing(around ?? jobs, around?.length ?? at)),
    ];
  }
  const spec = getLayerSpec(layer.kind);
  // One that reads its own mask, or the picture it retouches, draws by them.
  const reads = !!spec?.retouch || !!spec?.ownMask || readsBelow(job);
  const props = reads
    ? layer.props
    : Object.fromEntries(
        Object.entries(layer.props).filter(([key]) => !LAID_ON.has(key)),
      );
  return [
    { layers: [{ ...layer, props }], clips: job.clips },
    ...(reads
      ? under(row, at, true)
      : sizing(around ?? jobs, around?.length ?? at)),
  ];
}

/** The layer `of`, as the job at `at` has it drawn alone, and what it lies on. */
function layer(row: Row, at: number, of?: string): Part[] | null {
  const alone = of ? row.jobs[at].clips?.[of] : undefined;
  if (!alone?.length) return null;
  const photo = row.around ?? row.jobs;
  const lies = photo.findIndex(({ id }) => id === alone[0].id);
  return [
    { alone },
    ...alone,
    ...(lies > 0 ? shown(photo.slice(0, lies)) : []),
    ...under(row, at, true),
  ];
}

/** Every row a job carries of layers drawn alone, those they carry too. */
const rowsIn = ({ clips }: StepJob): StepJob[][] =>
  Object.values(clips ?? {}).flatMap((row) => [row, ...row.flatMap(rowsIn)]);

/** What the model looked at, piece by piece; null when that can't be told. */
function seen(photo: Document, { step, look, by }: Asked): Part[] | null {
  const jobs = jobsIn(photo);
  const at = jobs.findIndex(({ id }) => id === (by ?? step));
  if (at < 0) return null;
  if (look.saw === 'photo') {
    // The photo itself: whatever crops it since, or is laid over it.
    if (!look.of) return shown(jobs.slice(0, photoSideOf(jobs)));
    const lies = jobs.findIndex(({ id }) => id === look.of);
    return lies < 0 ? null : shown(jobs.slice(0, lies));
  }
  if (look.saw === 'user') return by ? under({ jobs }, at) : null;
  let row: Row = { jobs };
  let index = at;
  if (by) {
    // Drawn alone for `by`: where it is in the layers that carries.
    const [found, ...others] = rowsIn(jobs[at]).filter((each) =>
      each.some(({ id }) => id === step),
    );
    if (!found || others.some((other) => !sameData(other, found))) return null;
    row = { jobs: found, around: shown(jobs.slice(0, at)) };
    index = found.findIndex(({ id }) => id === step);
  }
  const looked = () => {
    switch (look.saw) {
      case 'under':
        return under(row, index, look.through);
      case 'own':
        return own(row, index, look.to);
      case 'layer':
        return layer(row, index, look.of);
      default:
        return null;
    }
  };
  const parts = looked();
  const also = (look.with ?? []).map((id) => layer(row, index, id));
  if (!parts || also.includes(null)) return null;
  return [...parts, ...also.flatMap((each) => each ?? [])];
}

/** Whether a model that answered in one document is shown the same in the other. */
export function sawTheSame(a: Document, b: Document, asked: Asked): boolean {
  const then = seen(a, asked);
  if (!then) return false;
  if (a.steps === b.steps && a.groups === b.groups) return true;
  const now = seen(b, asked);
  return !!now && sameData(then, now);
}

const photosOf = ({ layers = [], clips = {} }: Part): string[] => [
  ...photoRefs(layers),
  ...Object.values(clips).flat().flatMap(photosOf),
];

/** The other photos what the model looked at was made of. */
export const photosSeen = (photo: Document, asked: Asked): string[] => [
  ...new Set((seen(photo, asked) ?? []).flatMap(photosOf)),
];

/** Whether two documents make the same picture, hidden layers aside. */
export const showTheSame = (a: Document, b: Document): boolean =>
  (a.steps === b.steps && a.groups === b.groups) ||
  sameData(shown(jobsIn(a)), shown(jobsIn(b)));
