import { isOwnMask } from '../core/area/area';
import { dissolveSeed } from '../core/color/blend-modes';
import { hashString, stableStringify } from '../core/hash';
import { movesPicture } from '../core/place/placement';
import type { Placement, Rect, Size } from '../core/types';
import { getLayerSpec, type LayerKind, layerIs, readsUnder } from '../layers';
import type { BrushArt } from '../layers/brushes';
import type {
  Coloring,
  LayerRenderer,
  LayerScene,
  RenderContext,
} from '../layers/define';
import { isMaskable, layerSchema, type Shots } from '../layers/define';
import { photoRefs } from '../layers/refs';
import { renderers } from '../layers/renderers';
import {
  blendIfOf,
  knockoutOf,
  type LayerStyle,
  layerStyle,
  STYLE_OFF,
  stylePictureIds,
} from '../layers/style';
import { normalizeProps, type PropSchema } from '../schema';
import { vectorArt } from '../vector/drawing';
import { assetPixels } from './assets';
import {
  blendChange,
  blendInside,
  blendOver,
  decontaminated,
  knockedOut,
  mixedInto,
  withBlendIf,
} from './blend';
import { breather } from './breath';
import {
  forgetSpill,
  letGoOf,
  pin,
  reading,
  restSource,
  retire,
  scheduleSweep,
  unpin,
  unspill,
  unspillRows,
} from './cache';
import { createCanvas, stacked, toBitmap } from './canvas';
import { thumbnailOf } from './encode';
import {
  keepInside,
  type MaskSources,
  type MaskValues,
  maskOf,
} from './mask/mask';
import { APART, NOT_KEPT, UNDER } from './models/answering';
import { deskOf } from './models/desk';
import { type StepAnswer, slotOf } from './models/kept-answer';
import { drawPlaced, partOf } from './placed';
import type { StepFailure, StepJob, StepReport } from './protocol';
import {
  colorsUnder,
  photoLies,
  photoSideOf,
  photoUnder,
  sceneUnder,
} from './scene';
import { noteUsed, usedAt } from './screen/drew';
import { showsInPixels } from './screen/part-rules';
import { photoChain, sourceOf } from './sources';
import {
  type Entry,
  jobRefs,
  message,
  NO_SETTINGS,
  type Node,
  type PhotoState,
  photos,
  type Settings,
  SILENT,
  STALE,
  type Telling,
  tick,
  type Work,
} from './state';
import { pictureArt } from './strokes/laid-art';
import { pictureKey, samePixels } from './strokes/stroke-cache';
import { styled } from './style';

/*
 * Worker only. Steps drawn onto pixels: one step's layers in turn, a board's
 * steps on a buffer of their own, and the photo's steps chained, each
 * step's result kept by its chain so a run only recomputes from the first
 * step that actually changed.
 */

/**
 * Another photo's pixels, computed again if they were let go, through the
 * photos it reads in turn (`through`: the photos computed on the way, which
 * it may not read back). `null` only when the photo is not open (or closes
 * while it is read); any other failure is thrown, for the step reading it
 * to show.
 */
export async function shownPixels(
  photoId: string,
  through: ReadonlySet<string> = new Set(),
): Promise<ImageBitmap | null> {
  const photo = photos.get(photoId);
  if (!photo) return null;
  try {
    const final = photo.final;
    if (!final) return await sourceOf(photo);
    if (final.bitmap) return final.bitmap;
    const index = photo.chains.lastIndexOf(final.chain);
    if (index < 0) return await sourceOf(photo);
    if (through.has(photoId)) {
      throw new Error('These photos show each other in a circle.');
    }
    const node = await pixelsAt(photo, index, {
      live: () => !photo.dropped,
      status: () => {},
      restoring: new Set([...through, photoId]),
    });
    if (photo.final === final) final.bitmap = node.bitmap;
    return node.bitmap;
  } catch (error) {
    if (photo.dropped || photos.get(photoId) !== photo) return null;
    throw error;
  }
}

export async function computeStep(
  input: ImageBitmap,
  step: StepJob,
  inherited: Settings,
  tell: Telling,
  others: Map<string, ImageBitmap | null>,
  scale: number,
  sources: MaskSources,
  under: ImageBitmap | null = null,
  part?: RenderContext['part'],
  looks?: Looks,
  onto?: RenderContext['onto'],
) {
  const { status } = tell;
  const context: RenderContext = {
    ...inherited,
    photo: (id) => (others.has(id) ? (others.get(id) ?? null) : null),
    photoLies: (id) => {
      const other = photos.get(id);
      return other?.size ? photoLies(other.jobs, other.size) : null;
    },
    asset: assetPixels,
    status,
    progress: tell.progress,
    check: tell.check,
    desk: tell.desk,
    asker: tell.answers && {
      answers: tell.answers,
      step: step.id,
      // One of several layers is drawn on what those before it made.
      look: step.layers.length > 1 ? APART : UNDER,
    },
    scale,
    part,
    ...looks,
    onto,
    under,
    layer: sources.clip,
    art: brushArt(step, input, sources),
  };
  if (!step.enabled) {
    return { bitmap: input, settings: inherited, passthrough: true };
  }
  let current = input;
  try {
    for (const layer of step.layers) {
      const spec = getLayerSpec(layer.kind);
      if (!spec) throw new Error(`Unknown layer "${layer.kind}".`);
      const render = renderers[
        layer.kind as LayerKind
      ] as LayerRenderer<PropSchema>;
      const props = normalizeProps(layerSchema(spec), layer.props);
      if (onto) {
        await render(current, props, context);
        continue;
      }
      let out = toBitmap(await render(current, props, context));
      if (spec.role === 'pixel' && out !== current) {
        const mask =
          isMaskable(spec) && !spec.ownMask
            ? await maskOf(
                props as unknown as MaskValues,
                current,
                status,
                // What a layer that draws something drew, alone; whose
                // mask it is, so a live area's shapes sampled from it
                // don't read it as another layer.
                spec.overlay
                  ? { ...sources, own: out, below: under, self: step.id }
                  : { ...sources, below: under, self: step.id },
                context.asker && {
                  ...context.asker,
                  ...(sources.seen
                    ? { look: tell.answers?.seen ?? APART }
                    : {}),
                  own: { saw: 'own' },
                },
              )
            : null;
        if (mask && Number(props.maskDecontaminate) > 0) {
          const clean = decontaminated(
            out,
            mask,
            Number(props.maskDecontaminate),
          );
          out.close();
          out = clean;
        }
        const laid = [
          current,
          out,
          Number(props.opacity),
          String(props.blend),
        ] as const;
        const pattern = dissolving(step.id, scale);
        out = spec.overlay
          ? blendOver(...laid, true, mask, pattern)
          : blendChange(...laid, mask, pattern);
      }
      if (out !== current && current !== input) letGoOf(current);
      current = out;
    }
    return {
      bitmap: current,
      settings: {
        output: context.output,
        split: context.split,
        pdf: context.pdf,
        artboards: context.artboards,
      },
      passthrough: current === input,
    };
  } catch (error) {
    if (current !== input) current.close();
    // Replaced, not failed: nothing to show. Or not to be drawn at all.
    if (error === STALE || error === NOT_KEPT) throw error;
    return {
      bitmap: input,
      settings: inherited,
      passthrough: true,
      error: message(error),
    };
  }
}

/** Chains of every step: each covers the step, the ones before it, and the photos it reads. */
export const chainsOf = (steps: StepJob[]): string[] => linksOf(steps).chains;

/** What the photo itself is made from: its chain, and its ground. */
export const SOURCE = 'source';

const said = new WeakMap<StepJob, string>();

/** All a step says, as text, written once: with a mask of hundreds of strokes it is long. */
export function stepText(step: StepJob): string {
  let text = said.get(step);
  if (text === undefined) {
    text = stableStringify(step);
    said.set(step, text);
  }
  return text;
}

/** Every step's chain, and its ground (`PhotoState.grounds`): the same of the steps that are not of the finest in the picture alone, nor hidden. */
export function linksOf(steps: StepJob[]): {
  chains: string[];
  grounds: string[];
} {
  let chain = SOURCE;
  let ground = SOURCE;
  const grounds: string[] = [];
  const chains = steps.map((step) => {
    const refs = step.enabled ? jobRefs(step) : [];
    const own = stepText(step) + refs.map(photoChain).join(',');
    chain = hashString(chain + own);
    if (step.enabled && !showsInPixels(step)) ground = hashString(ground + own);
    grounds.push(ground);
    return chain;
  });
  return { chains, grounds };
}

/**
 * The pixels after step `index` (−1 is the source) of the photo's last run,
 * computed from the closest step still kept. Steps already computed for this
 * chain keep their report; only the pixels come back. The window hears of a
 * step as it is first kept (`computeAt`), not of its being read here.
 */
export function pixelsAt(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<Node> {
  if (index < 0) {
    return sourceOf(photo).then((bitmap) => ({
      bitmap,
      settings: NO_SETTINGS,
    }));
  }
  const step = photo.jobs[index];
  const chain = photo.chains[index];
  const entry = photo.steps.get(step.id);
  if (entry?.chain === chain && entry.bitmap) {
    entry.used = tick();
    return Promise.resolve({ bitmap: entry.bitmap, settings: entry.settings });
  }
  let job = photo.computing.get(chain);
  if (!job) {
    const started =
      entry?.chain === chain && entry.spill
        ? restoreAt(photo, index, step, chain, entry, work)
        : computeAt(photo, index, step, chain, work);
    const forget = () => {
      if (photo.computing.get(chain) === started) {
        photo.computing.delete(chain);
      }
    };
    started.then(forget, forget);
    photo.computing.set(chain, started);
    job = started;
  }
  return job.catch((error) => {
    // Started by a run that was replaced: it ends without the step, or
    // after keeping it. This work, still wanted, takes it from there.
    if (error === STALE && work.live() && !photo.dropped) {
      return pixelsAt(photo, index, work);
    }
    throw error;
  });
}

/**
 * `work` for computing the step at `index`, `chain`: what it tells goes
 * out, and it goes on, only while the photo's steps still have it there.
 * A newer run that changed something above it (a slider over a long
 * layer) keeps it; one that changed it or what is under it, or removed
 * it, stops it at its next piece (`RenderContext.check`), however far it
 * got, rather than at its end. `used`: models' answers it was drawn with
 * so far.
 */
export function stepWork(
  photo: PhotoState,
  index: number,
  chain: string,
  work: Work,
  size: StepAnswer['size'] = 'full',
): Work & { used: () => StepAnswer[] } {
  const used = new Map<string, StepAnswer>();
  const wanted = () => photo.chains[index] === chain && !photo.dropped;
  return {
    ...work,
    status: (text) => {
      if (wanted()) work.status(text);
    },
    progress: (done, total, left, message) => {
      const { id } = photo.jobs[index] ?? {};
      if (wanted()) work.progress?.(done, total, left, message, id);
    },
    check: () => {
      if (!wanted()) throw STALE;
    },
    desk: deskOf(photo, index, chain),
    answers: {
      photo,
      size,
      known: () => photo.known,
      used: (answer) => {
        const slot = slotOf(answer);
        const last = used.get(slot);
        if (!last || last.key === answer.key) {
          used.set(slot, answer);
          return;
        }
        // Two pictures in one place (a layer drawn twice, each its own
        // way): each is known by its pixels alone.
        used.set(slot, { ...last, look: APART });
        used.set(`${slot} ${answer.key}`, { ...answer, look: APART });
      },
    },
    used: () => [...used.values()],
  };
}

/**
 * Computes a step on `input`, with the other photos it reads. On a board,
 * `under` is the picture under the board. Both must be pinned.
 */
export async function computeWith(
  input: Node,
  step: StepJob,
  work: Work,
  scale: number,
  under: ImageBitmap | null = null,
) {
  const computed = await drawnWith(input, step, work, scale, under);
  if (computed.error) work.failed?.(step.id, computed.error);
  return computed;
}

async function drawnWith(
  input: Node,
  step: StepJob,
  work: Work,
  scale: number,
  under: ImageBitmap | null,
  onto?: RenderContext['onto'],
) {
  if (!work.live()) throw STALE;
  const isApart = step.layers.every(({ kind }) => getLayerSpec(kind)?.oneByOne);
  const refs = step.enabled && !isApart ? photoRefs(step.layers) : [];
  const others = new Map<string, ImageBitmap | null>();
  const shots = isApart ? shotsFor(work.restoring) : null;
  try {
    try {
      for (const id of refs) {
        const pixels = await shownPixels(id, work.restoring);
        pin([pixels]);
        others.set(id, pixels);
      }
    } catch (error) {
      if (error === STALE) throw error;
      // A photo it reads failed: the step shows why, as its own failure.
      return {
        bitmap: input.bitmap,
        settings: input.settings,
        passthrough: true,
        error: message(error),
      };
    }
    return await computeStep(
      input.bitmap,
      step,
      input.settings,
      {
        status: work.status,
        progress: work.progress ?? (() => {}),
        check: work.check ?? (() => {}),
        desk: work.desk,
        answers: work.answers,
      },
      others,
      scale,
      maskSources(input.bitmap, step, work, scale),
      under,
      undefined,
      {
        ...looksOf(step, work, scale),
        ...(shots ? { shots, leftOut: work.leftOut } : {}),
      },
      onto,
    );
  } finally {
    unpin([...others.values()]);
    shots?.end();
  }
}

/** Whether a step on a layer is only laid over what is there: all of it as it is drawn, nothing masked. */
function isPlain(job: StepJob, depth: number): boolean {
  if (boardAt(job, depth) || job.clips) return false;
  return (
    !job.enabled ||
    job.layers.every(({ kind, props }) => {
      const spec = getLayerSpec(kind);
      const own = spec && normalizeProps(layerSchema(spec), props);
      return (
        !!own &&
        !!spec?.laysOver?.(own) &&
        Number(own.opacity) >= 100 &&
        own.blend === 'source-over' &&
        own.mask === 'none'
      );
    })
  );
}

/** A layer's Dissolve pattern in a picture at `scale` of full size. */
const dissolving = (id: string, scale: number) => ({
  seed: dissolveSeed(id),
  perPixel: 1 / scale,
});

/**
 * Plain steps (`isPlain`) drawn over `input` on one canvas, a blend's or a
 * traced picture's hundreds, instead of each on a canvas of its own and
 * that over the last. Null when one of them can't be drawn: they are drawn
 * one by one then, and it says why.
 */
async function drawnTogether(
  input: Node,
  steps: StepJob[],
  work: Work,
  scale: number,
  under: ImageBitmap | null,
): Promise<Node | null> {
  const { width, height } = input.bitmap;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input.bitmap, 0, 0);
  const rest = breather();
  for (const step of steps) {
    await rest();
    context.save();
    const { error } = await drawnWith(input, step, work, scale, under, context);
    context.restore();
    if (error) return null;
  }
  return {
    bitmap: canvas.transferToImageBitmap(),
    settings: input.settings,
  };
}

/** A step's photos read while they are wanted (`Shots`); `end` lets go of those still held. */
function shotsFor(through?: ReadonlySet<string>): Shots & { end: () => void } {
  const held = new Map<string, ImageBitmap>();
  const done = (id: string) => {
    const bitmap = held.get(id);
    if (!bitmap) return;
    held.delete(id);
    unpin([bitmap]);
    // One made for this alone is written to the disk rather than kept.
    const photo = photos.get(id);
    if (photo?.drawn) restSource(photo);
  };
  const take = async (id: string) => {
    const there = held.get(id);
    if (there) return there;
    const bitmap = await shownPixels(id, through);
    if (!bitmap) return null;
    pin([bitmap]);
    held.set(id, bitmap);
    return bitmap;
  };
  return {
    take,
    done,
    async size(id) {
      const photo = photos.get(id);
      if (photo?.drawn && !photo.final && photo.size) return photo.size;
      const bitmap = await take(id);
      if (!bitmap) return null;
      const { width, height } = bitmap;
      done(id);
      return { width, height };
    },
    async rows(id, from, to) {
      const photo = photos.get(id);
      // On the disk, the rest of it stays there.
      if (photo?.drawn && !photo.final && !photo.source && photo.sourceSpill) {
        const rows = await unspillRows(photo.sourceSpill, from, to);
        if (rows) return rows;
      }
      const wasHeld = held.has(id);
      const bitmap = await take(id);
      if (!bitmap) return null;
      const rows = await createImageBitmap(
        bitmap,
        0,
        from,
        bitmap.width,
        to - from,
      );
      if (!wasHeld) done(id);
      return rows;
    },
    end: () => {
      for (const id of [...held.keys()]) done(id);
    },
  };
}

type Looks = Pick<
  RenderContext,
  'scene' | 'uncropped' | 'beyond' | 'shots' | 'leftOut'
>;

/** The photo's own picture as `step` sees it on what it is drawn on (`scene`, `uncropped`, `beyond`); null when that may show something else. */
function looksOf(step: StepJob, { scene }: Work, scale: number): Looks {
  const at = scene?.jobs.findIndex(({ id }) => id === step.id) ?? -1;
  if (!scene || at < 0) return { scene: null, uncropped: null, beyond: null };
  const { jobs, size, own } = scene;
  const seen = (found: { map: LayerScene['map'] } | null) =>
    found && { map: found.map, own };
  const colors = colorsUnder(jobs, at, size);
  return {
    scene: seen(sceneUnder(jobs, at, size)),
    uncropped: seen(photoUnder(jobs, at, size)),
    beyond: colors && {
      map: colors.map,
      own,
      through: coloring(colors.through, colors.size, scale),
    },
  };
}

/** Draws `jobs` (`colorsUnder`), of a `whole` picture, on a part of the photo cut off it. */
const coloring =
  (jobs: readonly StepJob[], whole: Size, scale: number): Coloring =>
  async (part, { x, y }) => {
    const context = part.getContext('2d');
    if (!context) return;
    for (const job of jobs) {
      const input = part.transferToImageBitmap();
      // Tones are judged by what is round them: here, the part itself.
      const isTone = job.layers.some(({ kind }) => kind === 'tone');
      const { bitmap } = await computeStep(
        input,
        job,
        NO_SETTINGS,
        SILENT,
        new Map(),
        scale,
        { asset: async () => null, clip: async () => null },
        null,
        isTone
          ? undefined
          : { x, y, whole, overall: null, from: null, once: true },
      );
      context.drawImage(bitmap, 0, 0);
      if (bitmap !== input) bitmap.close();
      input.close();
    }
  };

/**
 * The layers a step's brushes draw, by id, as the step carries them: as
 * vectors when they are shapes and paths, else drawn alone and cut to
 * where they draw. Each found once a step.
 */
function brushArt(
  step: StepJob,
  input: ImageBitmap,
  sources: MaskSources,
): RenderContext['art'] {
  const found = new Map<string, Promise<BrushArt | null>>();
  const find = async (id: string): Promise<BrushArt | null> => {
    const vector = vectorArt(step.clips?.[id], input);
    if (vector) return vector;
    return pictureArt(
      step,
      id,
      input,
      async (by) =>
        (by !== 1 ? await sources.larger?.(id, by) : null) ??
        (by === 1 ? sources.clip(id) : null),
    );
  };
  return (id) => {
    let art = found.get(id);
    if (!art) {
      art = find(id);
      found.set(id, art);
    }
    return art;
  };
}

/**
 * What a step's masks draw from: kept pixels by asset id, and what it clips
 * by, drawn alone on a clear picture the size of `size` (the picture the
 * step sees) at `scale`.
 */
function maskSources(
  size: ImageBitmap,
  step: StepJob,
  work: Work,
  scale: number,
): MaskSources {
  // What it draws from isn't the work's own: failed, it is this step's
  // failure, and what models say of it is said for this step.
  const { answers } = work;
  const read: Work = {
    ...work,
    failed: (_stepId, why) => work.failed?.(step.id, why),
    answers: answers && {
      ...answers,
      by: answers.by ?? step.id,
      seen: work.seen ? answers.seen : answers.by ? APART : { saw: 'user' },
    },
  };
  return {
    asset: assetPixels,
    clip: async (id) => {
      const jobs = step.clips?.[id];
      if (!jobs?.length) return null;
      const under = await underClip(work, step, jobs[0].id, size);
      if (!under) return drawOnClear(jobs, size, read, scale);
      // Its masks read the picture under it, not what this step sees.
      const there: Work = {
        ...read,
        seen: undefined,
        answers: read.answers && {
          ...read.answers,
          seen: { saw: 'photo', of: jobs[0].id },
        },
      };
      return reading([under], () => drawOnClear(jobs, under, there, scale));
    },
    larger: async (id, by) => {
      const jobs = step.clips?.[id];
      if (!jobs?.length) return null;
      const [blank] = createCanvas(size.width * by, size.height * by);
      const clear = blank.transferToImageBitmap();
      try {
        return await reading([clear], () =>
          drawOnClear(jobs, clear, read, scale * by),
        );
      } finally {
        clear.close();
      }
    },
    seen: work.seen,
  };
}

/**
 * The picture under `source`, a layer `step` clips by, in the photo's run:
 * when it lies under the step and the picture is the step's size (no crop
 * between them). Null otherwise; its masks then read what the step sees.
 */
async function underClip(
  work: Work,
  step: StepJob,
  source: string,
  size: ImageBitmap,
): Promise<ImageBitmap | null> {
  const { place } = work;
  if (!place) return null;
  const at = place.jobs.findIndex((job) => job.id === source);
  const own = place.jobs.findIndex((job) => job.id === step.id);
  if (at < 0 || at >= own) return null;
  const { bitmap } = await place.under(at);
  return bitmap.width === size.width && bitmap.height === size.height
    ? bitmap
    : null;
}

/**
 * `jobs` drawn on a clear picture the size of `under`, the picture they lie
 * on, a board's steps together as `compose` draws them, starting from the
 * output `settings` given: new pixels the caller closes. Their own masks
 * that read a picture (a subject, a live area) read `under`, as they do in
 * the photo, not the clear one. What a clipping mask clips by, an SVG's
 * pictures, traced and baked layers are drawn this way.
 */
export async function drawOnClear(
  jobs: StepJob[],
  under: ImageBitmap,
  work: Work,
  scale: number,
  settings: Settings = NO_SETTINGS,
): Promise<ImageBitmap> {
  const [blank] = createCanvas(under.width, under.height);
  const clear: Node = { bitmap: blank.transferToImageBitmap(), settings };
  const alone: Work = { ...work, seen: work.seen ?? under, scene: undefined };
  try {
    const drawn = await reading([clear.bitmap], () =>
      compose(clear, jobs, alone, scale),
    );
    if (drawn.bitmap !== clear.bitmap) letGoOf(clear.bitmap);
    return drawn.bitmap;
  } catch (error) {
    letGoOf(clear.bitmap);
    throw error;
  }
}

/** What a knockout board cuts through to (`computeBoard`). */
export type Ground = { floor: ImageBitmap | null; bottom: ImageBitmap | null };

const NO_GROUND: Ground = { floor: null, bottom: null };

/**
 * Whether a job only shapes the canvas (crop, size, turn): the photo under
 * the layers is what those leave, the ground a Deep knockout shows.
 */
const shapesCanvas = (job: StepJob) =>
  !job.board &&
  job.layers.length > 0 &&
  job.layers.every((layer) => getLayerSpec(layer.kind)?.role === 'geometry');

/** How many of the jobs, from the first, only shape the canvas. */
export function floorOf(jobs: StepJob[]): number {
  let count = 0;
  while (count < jobs.length && shapesCanvas(jobs[count])) count++;
  return count;
}

/** Whether a board's jobs hold a knockout layer, which needs its ground. */
const knocksOut = (jobs: StepJob[]) =>
  jobs.some((job) =>
    job.layers.some(
      (layer) => layer.kind === 'board' && knockoutOf(layer.props) !== null,
    ),
  );

/**
 * A photo's board (its jobs `board` of all its jobs `all`) computed over
 * `input`; a knockout layer on it cut through to the photo under the
 * layers, `under(n)` being the picture under the photo's job n.
 */
export async function computePhotoBoard(
  input: Node,
  board: StepJob[],
  all: StepJob[],
  work: Work,
  scale: number,
  under: (index: number) => Promise<Node>,
) {
  const floor = knocksOut(board) ? await under(floorOf(all)) : null;
  return reading(floor ? [floor.bitmap] : [], () =>
    computeBoard(input, board, work, scale, 0, null, {
      floor: floor?.bitmap ?? null,
      bottom: null,
    }),
  );
}

/** Index of the first step of the board that step `index` is on. */
export function boardStart(jobs: StepJob[], index: number): number {
  const id = jobs[index].board;
  let start = index;
  while (start > 0 && jobs[start - 1].board === id) start--;
  return start;
}

/** What a board drawn alone lies on in the photo (`drawOnClear`), when something on it draws from that; null otherwise. */
const thereFor = ({ seen }: Work, { bitmap }: Node, jobs: StepJob[]) =>
  seen?.width === bitmap.width &&
  seen.height === bitmap.height &&
  jobs.some(({ layers }) => layers.some(readsUnder))
    ? seen
    : null;

/**
 * The board a job is on at `depth`: 0 its outermost (`board`), then each
 * board inside that one (`nested`).
 */
export function boardAt(
  job: StepJob,
  depth: number,
): { board: string; boardFrom?: 'below' } | undefined {
  if (depth === 0) {
    return job.board
      ? { board: job.board, boardFrom: job.boardFrom }
      : undefined;
  }
  return job.nested?.[depth - 1];
}

/** A layer drawn as what is on it alone: no mask, style or blending of its own. */
const BARE = {
  ...STYLE_OFF,
  styleFill: 100,
  styleBlendIf: false,
  styleKnockout: 'none',
  styleInside: false,
  mask: 'none',
  opacity: 100,
  blend: 'source-over',
};

/**
 * A layer's steps with what they fill filled solid, and the layer as its
 * picture alone; null when nothing on it is filled with what shows through.
 */
function filledSolid(jobs: readonly StepJob[]): StepJob[] | null {
  let through = false;
  const solid = jobs.map((job, at) => ({
    ...job,
    layers: job.layers.map((layer, on) => {
      if (at === 0 && on === 0) {
        return { ...layer, props: { ...layer.props, ...BARE } };
      }
      const props = getLayerSpec(layer.kind)?.filledSolid?.(layer.props);
      if (!props) return layer;
      through = true;
      return { ...layer, props };
    }),
  }));
  return through ? solid : null;
}

/**
 * A board's steps `jobs`, from its first, drawn onto a see-through buffer
 * the size of `base`, styled (its shadows, glows, stroke and overlay drawn
 * from it, `render/style.ts`) and blended onto `base` with the board's
 * opacity, blend mode and mask (the first step's `board` layer). Effects on the board touch
 * only what is on it; on a board `from` below, the buffer starts as a copy
 * of `base`, so they change the picture under it. A board inside it (a
 * layer in a layer, `depth` + 1) draws the same way onto its buffer.
 * `around` is what shows under `base` when `base` is a board's buffer
 * (null when `base` is the whole picture). A knockout board cuts through
 * to `ground`: Deep to its `floor` (the photo under its layers), Shallow
 * to the `bottom` of the board it is in (clear when null). `base` must be
 * pinned, and so must the ground.
 */
export async function computeBoard(
  base: Node,
  jobs: StepJob[],
  work: Work,
  scale: number,
  depth = 0,
  around: ImageBitmap | null = null,
  ground: Ground = NO_GROUND,
) {
  const [first] = jobs;
  // The board's own step, unless a board inside it comes first.
  const owned = !boardAt(first, depth + 1);
  if (owned && !first.enabled) {
    return { bitmap: base.bitmap, settings: base.settings, passthrough: true };
  }
  const below = boardAt(first, depth)?.boardFrom === 'below';
  const [blank, context] = createCanvas(base.bitmap.width, base.bitmap.height);
  if (below) context.drawImage(base.bitmap, 0, 0);
  let buffer: Node = {
    bitmap: blank.transferToImageBitmap(),
    settings: base.settings,
  };
  // Made again each run, the same pixels: strokes drawn over the last one
  // that read it are found again (`stroke-cache.ts`).
  samePixels(buffer.bitmap, below ? pictureKey(base.bitmap) : 'clear');
  // What shows under the board: a board that starts as a copy of what is
  // under it already shows it; one in a board sees through that board's
  // buffer to what is under it. Drawn alone, one that draws from what is
  // under it still sees what is there.
  const beneath = around ?? (depth === 0 ? thereFor(work, base, jobs) : null);
  const seen = below || !beneath ? null : stacked(beneath, base.bitmap);
  const under = below ? around : (seen ?? base.bitmap);
  // What a layer drawn alone sees (`drawOnClear`) stands for the clear
  // picture under it, so it is the board's own masks' alone: those on it
  // read the board's pixels, as they do in the photo.
  const inside: Work = work.seen ? { ...work, seen: undefined } : work;
  const own = owned ? first.layers[0] : undefined;
  const spec = getLayerSpec('board');
  const props = normalizeProps(
    spec ? layerSchema(spec) : {},
    own?.kind === 'board' ? own.props : {},
  );
  const draw = async (on: StepJob[]) => {
    // Up to here they are drawn one by one: one of them couldn't be with others.
    let apart = 0;
    for (let i = 0; i < on.length; ) {
      const job = on[i];
      const inner = boardAt(job, depth + 1);
      let end = i + 1;
      if (inner) {
        while (
          end < on.length &&
          boardAt(on[end], depth + 1)?.board === inner.board
        ) {
          end++;
        }
      }
      const input = buffer;
      if (!inner && i >= apart && isPlain(job, depth + 1)) {
        let last = end;
        while (last < on.length && isPlain(on[last], depth + 1)) last++;
        const together =
          last > end
            ? await reading([input.bitmap], () =>
                drawnTogether(input, on.slice(i, last), inside, scale, under),
              )
            : null;
        if (together) {
          letGoOf(input.bitmap);
          buffer = together;
          i = last;
          continue;
        }
        apart = last;
      }
      const computed = await reading([input.bitmap], () =>
        inner
          ? computeBoard(
              input,
              on.slice(i, end),
              inside,
              scale,
              depth + 1,
              under,
              // A board starting as what is under it starts as `base`.
              { floor: ground.floor, bottom: below ? base.bitmap : null },
            )
          : computeWith(input, job, inside, scale, under),
      );
      // Buffers belong to this computation alone: no photo holds them, but
      // a model may read one after it (`letGoOf`).
      if (computed.bitmap !== input.bitmap) letGoOf(input.bitmap);
      buffer = { bitmap: computed.bitmap, settings: computed.settings };
      i = end;
    }
  };
  // Moved, scaled or bent as one picture (a smart object's transform):
  // the part of it its `source` names, into its box.
  const place = () => {
    const placement = props.placement as Placement;
    const source = props.source as Rect | undefined;
    if (!placement || !movesPicture(placement, source)) return;
    const placed = toBitmap(
      drawPlaced(
        source ? partOf(buffer.bitmap, source) : buffer.bitmap,
        placement,
        buffer.bitmap,
      ),
    );
    letGoOf(buffer.bitmap);
    buffer = { ...buffer, bitmap: placed };
  };
  const isOnShown = (job: StepJob) => !!job.onShown && !boardAt(job, depth + 1);
  try {
    await draw(jobs.filter((job) => !isOnShown(job)));
    place();
    await draw(jobs.filter(isOnShown));
  } finally {
    if (seen && seen !== base.bitmap && seen !== around) seen.close();
  }
  let mask: OffscreenCanvas | null;
  try {
    mask = await reading([buffer.bitmap], () =>
      maskOf(
        props as unknown as MaskValues,
        base.bitmap,
        work.status,
        {
          ...maskSources(
            base.bitmap,
            owned ? first : { ...first, clips: {} },
            work,
            scale,
          ),
          own: buffer.bitmap,
          below: around,
          self: first.id,
        },
        work.answers && {
          answers: work.answers,
          step: first.id,
          look: work.seen ? (work.answers.seen ?? APART) : UNDER,
          // A layer drawn so far is told by the last step shown on it.
          own: {
            saw: 'own',
            to: jobs.filter((job) => job.enabled).at(-1)?.id ?? first.id,
          },
        },
      ),
    );
    // What moves what is on the layer moves the mask that shapes it.
    if (mask && !below && isOwnMask(props)) {
      mask = await bentMask(mask, jobs.slice(1), inside, scale, depth);
    }
  } catch (failed) {
    letGoOf(buffer.bitmap);
    // Replaced meanwhile, not failed: whoever still wants it takes it up.
    if (failed === STALE || failed === NOT_KEPT) throw failed;
    // As a step whose mask fails: the board shows its error, not itself.
    work.failed?.(first.id, message(failed));
    return {
      bitmap: base.bitmap,
      settings: base.settings,
      passthrough: true,
    };
  }
  let drawn = buffer.bitmap;
  let mixMask = mask;
  if (mask && Number(props.maskDecontaminate) > 0) {
    // Colors along the mask's soft edge from those fully inside.
    const clean = decontaminated(drawn, mask, Number(props.maskDecontaminate));
    letGoOf(drawn);
    drawn = clean;
  }
  const style = layerStyle(props);
  // Filled with what shows through: the stroke goes round the shape.
  const solid = style?.stroke && filledSolid(jobs);
  let outline: ImageBitmap | null = null;
  if (solid) {
    const [empty] = createCanvas(drawn.width, drawn.height);
    const clear: Node = { ...base, bitmap: empty.transferToImageBitmap() };
    try {
      const whole = await reading([clear.bitmap], () =>
        computeBoard(
          clear,
          solid,
          { ...work, effects: undefined, scene: undefined },
          scale,
          depth,
          around ?? base.bitmap,
        ),
      );
      outline = mask ? keepInside(whole.bitmap, mask) : whole.bitmap;
      if (outline !== whole.bitmap) letGoOf(whole.bitmap);
    } catch (failed) {
      letGoOf(drawn);
      throw failed;
    } finally {
      if (outline !== clear.bitmap) letGoOf(clear.bitmap);
    }
  }
  // As in Photoshop, the mask shapes what is on the layer and the style
  // follows that shape.
  if (style && mask) {
    const inside = keepInside(drawn, mask);
    letGoOf(drawn);
    drawn = inside;
    mixMask = null;
  }
  // A knockout layer: under where it draws (its Fill opacity aside), the
  // layers below it are cut away to its ground.
  const knockout = knockoutOf(props);
  const backdrop = knockout
    ? knockedOut(
        base.bitmap,
        knockout === 'deep' || depth === 0 ? ground.floor : ground.bottom,
        drawn,
      )
    : base.bitmap;
  if (style) {
    const pictures = await picturesOf(style);
    // A layer mixed normally: its effects' blends mix with what is under it.
    drawn = styled(
      drawn,
      style,
      String(props.blend) === 'source-over' ? backdrop : null,
      work.effects?.of === first.id ? work.effects.tell : undefined,
      outline,
      pictures,
    );
    if (outline) letGoOf(outline);
  }
  const blendIf = blendIfOf(props);
  if (blendIf) mixMask = withBlendIf(mixMask, drawn, base.bitmap, blendIf);
  if (backdrop !== base.bitmap) {
    // Drawn on what is left, then faded into the picture as one.
    const full = blendOver(
      backdrop,
      drawn,
      100,
      String(props.blend),
      true,
      null,
      dissolving(first.id, scale),
    );
    backdrop.close();
    const bitmap = mixedInto(base.bitmap, full, Number(props.opacity), mixMask);
    return { bitmap, settings: buffer.settings, passthrough: false };
  }
  if (props.styleInside) {
    const bitmap = blendInside(
      base.bitmap,
      drawn,
      Number(props.opacity),
      String(props.blend),
      mixMask,
      dissolving(first.id, scale),
    );
    return { bitmap, settings: buffer.settings, passthrough: false };
  }
  const at = [
    base.bitmap,
    drawn,
    Number(props.opacity),
    String(props.blend),
  ] as const;
  const pattern = dissolving(first.id, scale);
  // A board that started as what is under it holds all of that, changed;
  // with effects of its own it is a layer like any other.
  const bitmap =
    below && !style
      ? blendChange(...at, mixMask, pattern)
      : blendOver(...at, true, mixMask, pattern);
  return { bitmap, settings: buffer.settings, passthrough: false };
}

/** The pictures a style's patterns repeat; one that is missing is left out. */
async function picturesOf(
  style: LayerStyle,
): Promise<ReadonlyMap<string, ImageBitmap>> {
  const found = await Promise.all(
    stylePictureIds(style).map(
      async (id) => [id, await assetPixels(id)] as const,
    ),
  );
  return new Map(found.flatMap(([id, each]) => (each ? [[id, each]] : [])));
}

/**
 * A layer's mask as the steps on the layer that move its picture (`jobs`:
 * liquify, pins, planes) leave it: a thing cut out bends with its outline.
 * Older ones moved the picture alone.
 */
async function bentMask(
  mask: OffscreenCanvas,
  jobs: StepJob[],
  work: Work,
  scale: number,
  depth: number,
): Promise<OffscreenCanvas> {
  const bend = jobs.filter(
    (job) =>
      job.enabled &&
      !boardAt(job, depth + 1) &&
      job.layers.every(
        ({ kind, props }) => layerIs(kind, 'moves') && props.sharp,
      ),
  );
  if (!bend.length) return mask;
  const { width, height } = mask;
  let node: Node = {
    bitmap: mask.transferToImageBitmap(),
    settings: NO_SETTINGS,
  };
  for (const job of bend) {
    const next = await computeWith(node, job, work, scale);
    if (next.bitmap !== node.bitmap) node.bitmap.close();
    node = { bitmap: next.bitmap, settings: NO_SETTINGS };
  }
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(node.bitmap, 0, 0);
  node.bitmap.close();
  return canvas;
}

/**
 * `jobs` drawn over `start` (at full size unless `scale` says less), a
 * board's steps together as a run draws them. `start` must be pinned; the
 * result is `start` itself when nothing changed it, otherwise new pixels
 * the caller closes.
 */
export async function compose(
  start: Node,
  jobs: StepJob[],
  work: Work,
  scale = 1,
): Promise<Node> {
  let node = start;
  // The picture under the layers: a knockout layer's ground.
  const floorAt = floorOf(jobs);
  let floor = floorAt === 0 ? start.bitmap : null;
  for (let i = 0; i < jobs.length; ) {
    const job = jobs[i];
    let end = i + 1;
    if (job.board) {
      while (end < jobs.length && jobs[end].board === job.board) end++;
    }
    const input = node;
    const ground = { floor, bottom: null };
    const computed = await reading([input.bitmap], () =>
      job.board
        ? computeBoard(input, jobs.slice(i, end), work, scale, 0, null, ground)
        : computeWith(input, job, work, scale),
    );
    if (
      computed.bitmap !== input.bitmap &&
      input.bitmap !== start.bitmap &&
      input.bitmap !== floor
    ) {
      letGoOf(input.bitmap);
    }
    node = { bitmap: computed.bitmap, settings: computed.settings };
    i = end;
    if (i === floorAt) floor = node.bitmap;
  }
  if (floor && floor !== start.bitmap && floor !== node.bitmap) floor.close();
  return node;
}

/* ---------- a photo's steps ---------- */

/**
 * Every step of the photo's last run that couldn't be drawn, in their
 * order: what a step off a layer said, and what the last step of each layer
 * did, which draws the whole layer.
 */
export function failuresOf(photo: PhotoState): StepFailure[] {
  const { jobs, chains } = photo;
  return jobs.flatMap((job, index) => {
    if (job.board && jobs[index + 1]?.board === job.board) return [];
    const kept = photo.steps.get(job.id)?.report;
    const report =
      kept?.chain === chains[index] ? kept : photo.reports.get(chains[index]);
    return report?.failed ?? [];
  });
}

/** Reports kept per photo for going back; the oldest go first. */
const REPORTS_KEPT = 300;

function remember(photo: PhotoState, report: StepReport) {
  photo.reports.delete(report.chain);
  photo.reports.set(report.chain, report);
  if (photo.reports.size > REPORTS_KEPT) {
    const oldest = photo.reports.keys().next().value;
    if (oldest !== undefined) photo.reports.delete(oldest);
  }
}

/**
 * A step's pixels read back from the disk's scratch, where they went when
 * they were let go; computed again when they can't be read.
 */
async function restoreAt(
  photo: PhotoState,
  index: number,
  step: StepJob,
  chain: string,
  entry: Entry,
  work: Work,
): Promise<Node> {
  const bitmap = await unspill(entry.spill);
  if (!bitmap) {
    forgetSpill(entry.spill);
    entry.spill = null;
    return computeAt(photo, index, step, chain, work);
  }
  if (photo.steps.get(step.id) === entry && !photo.dropped) {
    entry.bitmap = bitmap;
    entry.used = tick();
    // It counts again: something else may go now.
    scheduleSweep();
  } else {
    // The step changed meanwhile: these pixels are this read's alone.
    retire([bitmap]);
  }
  if (!work.live()) throw STALE;
  return { bitmap, settings: entry.settings };
}

async function computeAt(
  photo: PhotoState,
  index: number,
  step: StepJob,
  chain: string,
  work: Work,
): Promise<Node> {
  // A board's step is its board so far, over what is below the board.
  const start = step.board ? boardStart(photo.jobs, index) : index;
  const input = await pixelsAt(photo, start - 1, work);
  const board = photo.jobs.slice(start, index + 1);
  const under = (at: number) => pixelsAt(photo, at - 1, work);
  const own = stepWork(photo, index, chain, work);
  // A photo its steps read may not read it back (`shownPixels`): that would
  // wait on this very step.
  const id = [...photos].find(([, each]) => each === photo)?.[0];
  const failed: StepFailure[] = [];
  const placed: Work = {
    ...own,
    failed: (stepId, why) => failed.push({ stepId, why }),
    place: {
      jobs: photo.jobs,
      async under(at) {
        const node = await under(at);
        // Part of a layer (a board): drawn at full size for this step alone.
        const [last, next] = [photo.jobs[at - 1], photo.jobs[at]];
        if (last?.board && last.board === next?.board) {
          for (const each of usedAt(photo, 'full', photo.chains[at - 1])) {
            own.answers?.used({ ...each, for: step.id });
          }
        }
        return node;
      },
    },
    scene: {
      jobs: photo.jobs,
      size: photo.size ?? input.bitmap,
      own: async (use) => {
        const { bitmap } = await under(photoSideOf(photo.jobs));
        return reading([bitmap], () => use(bitmap));
      },
    },
    restoring: id ? new Set([...(work.restoring ?? []), id]) : work.restoring,
  };
  return reading([input.bitmap], async () => {
    const computed = step.board
      ? await computePhotoBoard(input, board, photo.jobs, placed, 1, under)
      : await computeWith(input, step, placed, 1);
    const bitmap = computed.bitmap;
    // Kept even if this run was replaced: the next run may reach the same
    // chain. Only pixels that belong to no step any more are thrown away.
    const belongs = () => photo.chains[index] === chain && !photo.dropped;
    const discard = () => {
      if (bitmap !== input.bitmap) bitmap.close();
      return STALE;
    };
    if (!belongs()) throw discard();
    const previous = photo.steps.get(step.id);
    const kept = previous?.chain === chain ? previous : null;
    const report: StepReport = kept?.report ?? {
      stepId: step.id,
      chain,
      width: bitmap.width,
      height: bitmap.height,
      thumb: await thumbnailOf(bitmap),
      passthrough: computed.passthrough,
      ...(failed.length ? { failed } : {}),
    };
    if (!belongs()) throw discard();
    noteUsed(photo, 'full', chain, own.used());
    const next: Entry = {
      chain,
      bitmap,
      settings: computed.settings,
      report,
      used: tick(),
    };
    if (previous?.bitmap) retire([previous.bitmap]);
    forgetSpill(previous?.spill);
    photo.steps.set(step.id, next);
    remember(photo, report);
    // The last run may not be what computed it, nor ever ask for it (it is
    // under a step it joined, or read back): told here, once.
    if (!kept) photo.tell?.(report);
    // Keep memory in check between the steps of a long run.
    scheduleSweep();
    if (!work.live()) throw STALE;
    return { bitmap, settings: computed.settings };
  });
}
