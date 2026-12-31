import { dissolveSeed } from '../core/color/blend-modes';
import { hashString, stableStringify } from '../core/hash';
import { movesPicture } from '../core/place/placement';
import type { Placement, Rect } from '../core/types';
import { getLayerSpec, type LayerKind } from '../layers';
import type { BrushArt } from '../layers/brushes';
import { isMaskable, layerSchema } from '../layers/define';
import { gpuRenderers, NOT_ON_GPU_YET } from '../layers/gpu-renderers';
import { photoRefs } from '../layers/refs';
import { blendIfOf, knockoutOf, layerStyle } from '../layers/style';
import { normalizeProps, type PropSchema } from '../schema';
import { vectorArt } from '../vector/drawing';
import {
  canSpill,
  forgetSpill,
  forgetStepSpill,
  forgetUnreadable,
  isClosed,
  movedTo,
  pin,
  reading,
  retire,
  scheduleSweep,
  unpin,
  unspill,
} from './cache';
import { canvasOfLevels } from './canvas';
import { assetPicture } from './gpu/asset-pictures';
import { blendPictures, knockedOutPicture, mixedPictures } from './gpu/blend';
import { blendIfPicture } from './gpu/blend-if';
import { drawnBoxOf } from './gpu/bounds';
import { scaledPicture } from './gpu/copies';
import { decontaminatedPicture } from './gpu/decontaminate';
import { gpuDevice } from './gpu/device';
import { emptyPicture } from './gpu/empty';
import { type GpuMaskSources, gpuMaskOf, keepInsidePicture } from './gpu/mask';
import { type FusedLayer, fusedPicture } from './gpu/math/fused';
import type { OtherPhoto } from './gpu/other-photo';
import {
  closePicture,
  copyOfPicture,
  levelsOf,
  type Picture,
} from './gpu/picture';
import { thumbnailFileOf } from './gpu/readout';
import type { GpuContext, GpuRenderer } from './gpu/renderer';
import { partOfPicture, placedPicture } from './gpu/resample';
import { styledPicture } from './gpu/style';
import type { MaskValues } from './mask/mask';
import { pointsOf } from './point-steps';
import type { StepFailure, StepJob, StepReport } from './protocol';
import { previewScaleOf, scaledSize } from './screen/copy-sizes';
import { photoChain, sourceOf } from './sources';
import {
  type BoardSoFar,
  type Entry,
  isHdr,
  jobRefs,
  keepsNothing,
  message,
  NO_SETTINGS,
  type Node,
  OtherFailed,
  type PhotoState,
  photos,
  type Settings,
  STALE,
  type Telling,
  tick,
  type Work,
  waitingOn,
} from './state';
import { pictureKey, samePixels } from './strokes/stroke-cache';
import {
  closeSurface,
  isGone,
  onDevice,
  pictureOf,
  type Surface,
  surfaceOf,
  surfaceRows,
} from './surface';

/*
 * Worker only. Steps drawn onto pixels, on the GPU in 32-bit floats
 * (docs/high-bit-pipeline.md): one step's layers in turn (each layer's
 * GPU renderer, `layers/gpu-renderers.ts`, laid over its input through its
 * mask at its opacity and blend), a board's steps on a picture of their
 * own, and the photo's steps chained, each step's result kept by its chain
 * (a surface, `surface.ts`) so a run only recomputes from the first step
 * that actually changed.
 */

/**
 * Another photo's pixels, read back or computed again if they were let
 * go, through the photos it reads in turn (`through`: the photos computed
 * on the way, which it may not read back). Its last result, what
 * `photoChain` names; one that can't be worked out again (its steps, or
 * the photos they read, changed since: `shownResult`) and was let go is
 * an error until its run ends and the photos reading it run again, never
 * other pixels under its name. `null` only when the photo is not open (or
 * closes while it is read); any other failure is thrown, for the step
 * reading it to show.
 */
export async function shownPixels(
  photoId: string,
  through: ReadonlySet<string> = new Set(),
): Promise<Surface | null> {
  const photo = photos.get(photoId);
  if (!photo) return null;
  try {
    const final = photo.final;
    if (!final || final.chain === 'source') return await sourceOf(photo);
    if (final.surface && !isGone(final.surface)) return final.surface;
    if (isStale(shownResult(photo)))
      return await lastResult(photo, final.chain, through);
    const index = photo.chains.lastIndexOf(final.chain);
    if (through.has(photoId)) {
      throw new Error('These photos show each other in a circle.');
    }
    const node = await pixelsAt(photo, index, {
      live: () => !photo.dropped,
      status: () => {},
      restoring: new Set([...through, photoId]),
    });
    if (photo.final === final) final.surface = node.surface;
    return node.surface;
  } catch (error) {
    if (photo.dropped || photos.get(photoId) !== photo) return null;
    // Its steps changed while it was worked out: as it shows now.
    if (error === STALE) return shownPixels(photoId, through);
    throw error;
  }
}

/**
 * Where another photo's latest result is kept now, read back from
 * nowhere: on the GPU, or on the disk's scratch where its pixels were let
 * go (a surface of spills, `surfaceRows` reads a band of it); computed
 * first (`shownPixels`) only when it is kept nowhere. Its file's pixels
 * only when it shows them (no step's result): never for a result let go.
 * Null when the photo is not open.
 */
export async function keptPixels(
  photoId: string,
  through: ReadonlySet<string> = new Set(),
): Promise<Surface | null> {
  const photo = photos.get(photoId);
  if (!photo) return null;
  const final = photo.final;
  if (final?.surface && !isGone(final.surface)) return final.surface;
  if (!final || final.chain === 'source') {
    if (photo.source && !isGone(photo.source)) return photo.source;
    if (photo.sourceSpill) return photo.sourceSpill;
  } else {
    // Kept by its step, whatever its steps are now (a run of new ones
    // goes on): written to the scratch when it was let go, by its step or,
    // no step holding it, as the result.
    const [, entry] = keptWith(photo, final.chain);
    if (entry?.surface && !isGone(entry.surface)) return entry.surface;
    if (entry?.spill) return entry.spill;
    if (final.spill) return final.spill;
  }
  return shownPixels(photoId, through);
}

/**
 * Another photo for a step's layers (`OtherPhoto`), as it was kept when
 * the step began (`kept`: on the GPU, or on the disk's scratch): every
 * band of its rows and its picture are of that one result, even if the
 * photo is edited meanwhile (a long merge never mixes two). On the
 * scratch, it stays there until the step is `done` (`pin`; a spill
 * forgotten meanwhile goes then). On the GPU, it is held only while a
 * layer has its picture (till `letGo`): else the engine may write it to
 * the scratch (a merge reading 80 shots a band at a time holds none of
 * them), and its rows are read there (`movedTo`, the same pixels). Let
 * go where it can't be followed (a preview, or with no scratch), the
 * same result is found again (`again`), computed again if it must be.
 * Its files on the scratch that can't be read (a write that failed) are
 * forgotten, and it is found so too. No longer shown (an edit let it go
 * meanwhile): `STALE`, never another result; shown but not to be had
 * again, an error the step shows. A result that can't be worked out again
 * from the first (its photo's steps changed since: `held`) is let go as
 * any other, to the scratch, and read there, found again where it went
 * (`again`: `lastResult`, else `Waiting` for its photo's run); with no
 * room there, it stays where it is, held, to the step's end (counted in
 * the budget as pinned): let go, the step would only begin again and find
 * it so again. Its picture is read back from the scratch only when a
 * layer asks for it whole.
 */
function otherPhoto(
  kept: Surface,
  again: () => Promise<Surface | null>,
  held: boolean,
): OtherPhoto & { done(): void } {
  let at = kept;
  /** Whether `at` stays where it is till the step is done: held, with no room on the scratch. */
  const stays = () => held && !canSpill();
  /** Whether `at` is pinned: on the scratch, staying, or a picture a layer has. */
  let pinned = !at.device || stays();
  if (pinned) pin([at]);
  /** Its picture read back from the scratch, the handle's own (pinned, so it counts). */
  let back: Promise<Surface | null> | null = null;
  /** The same result found again (`again`), or `STALE` when it isn't shown any more. */
  const foundAgain = async () => {
    const found = await again();
    if (!found) throw STALE;
    const hold = !found.device;
    if (hold) pin([found]);
    if (pinned) unpin([at]);
    at = found;
    pinned = hold;
    return at;
  };
  /**
   * Where its pixels are now: on the scratch once the engine wrote them
   * there, but a picture a layer has (pinned) stays till it is let go.
   */
  const now = async () => {
    const moved = at.device && !pinned ? movedTo(at) : null;
    if (moved) {
      pin([moved]);
      if (pinned) unpin([at]);
      at = moved;
      pinned = true;
    }
    if (!isClosed(at)) return at;
    // Let go nowhere it can be read: found again, if it is still shown.
    return foundAgain();
  };
  /**
   * `at`, on the scratch, can't be read back (its write failed): forgotten
   * there, and found again as `now` does, decoded or computed again. Not
   * readable then either, it is gone for good: an error the step shows.
   */
  const unreadable = async (tried: number) => {
    if (tried > 0) {
      throw new Error('Another photo’s pixels could not be read back.');
    }
    forgetUnreadable(at);
    await foundAgain();
  };
  const letBack = () => {
    void back?.then((surface) => {
      unpin([surface]);
      if (surface) closeSurface(surface);
    });
    back = null;
  };
  return {
    width: kept.width,
    height: kept.height,
    async picture() {
      for (let tried = 0; ; tried++) {
        const where = back ? null : await now();
        if (where?.device) {
          if (!pinned) pin([where]);
          pinned = true;
          onDevice(where, await gpuDevice());
          return pictureOf(where);
        }
        // Read back onto the device work goes on, once; a failure putting
        // it up (a lost device) is the step's, its files kept.
        back ??= unspill(where).then((surface) => {
          pin([surface]);
          return surface;
        });
        const surface = await back.catch((error) => {
          back = null;
          throw error;
        });
        if (surface) return pictureOf(surface);
        back = null;
        await unreadable(tried);
      }
    },
    async rows(top, bottom) {
      for (let tried = 0; ; tried++) {
        const where = (await back) ?? (await now());
        if (where.device) onDevice(where, await gpuDevice());
        try {
          return await reading([where], () => surfaceRows(where, top, bottom));
        } catch (error) {
          if (where.device || where !== at) throw error;
          await unreadable(tried);
        }
      }
    },
    async onGpu() {
      const where = (await back) ?? (await now());
      if (!where.device) return null;
      pin([where]);
      try {
        onDevice(where, await gpuDevice());
        return { picture: pictureOf(where), done: () => unpin([where]) };
      } catch (error) {
        unpin([where]);
        throw error;
      }
    },
    letGo() {
      letBack();
      if (!at.device || stays()) return;
      if (pinned) unpin([at]);
      pinned = false;
    },
    done() {
      letBack();
      if (pinned) unpin([at]);
      pinned = false;
    },
  };
}

/** Photo `id` for a step's layers (`otherPhoto`), where `work` finds it now; null when it is not open. */
export async function otherPhotoFor(id: string, work: Work) {
  // A result other than the one the step's chain holds is never read
  // under it: the step waits for its photo's run with that result.
  const was = work.reads?.get(id);
  const held = () => was === undefined || photoChain(id) === was;
  if (!held()) throw waitingOn(photos.get(id));
  const photo = photos.get(id);
  const shown = shownResult(photo);
  /** Whether the photo still shows the result the step began with. */
  const same = () => photos.get(id) === photo && shownResult(photo) === shown;
  const find = () => (work.shown ?? keptPixels)(id, work.restoring);
  const kept = await find();
  if (!held() || !same()) throw waitingOn(photos.get(id));
  // That result again, or nothing: never another. A result its photo's
  // steps no longer have can't be worked out again: found where it went.
  const stale = isStale(shown);
  const again = async () => {
    if (!same()) return null;
    if (stale && photo && shown) {
      return lastResult(
        photo,
        shown.slice(STALE_RESULT.length),
        work.restoring,
      );
    }
    const surface = await find();
    return same() ? surface : null;
  };
  return kept ? otherPhoto(kept, again, stale) : null;
}

/** How `shownResult` names a result its photo's steps no longer have. */
const STALE_RESULT = 'stale:';

/** Whether `shownResult` named a result that can't be worked out again. */
export const isStale = (shown: string | null) =>
  shown?.startsWith(STALE_RESULT) ?? false;

/** The step a photo keeps its result `chain` with (its id and entry), whatever its steps are now. */
function keptWith(
  photo: PhotoState,
  chain: string,
): [string, Entry] | [null, null] {
  for (const [id, entry] of photo.steps) {
    if (entry.chain === chain) return [id, entry];
  }
  return [null, null];
}

/**
 * A photo's last result (`chain`) that can't be worked out again: as it
 * is kept, or read back from where it went on the scratch (by its step,
 * or as the result), else `Waiting` for its run to end (it fails with
 * `OtherFailed` when that run failed).
 */
async function lastResult(
  photo: PhotoState,
  chain: string,
  /** The photos waiting on it (`Work.restoring`). */
  waiters: ReadonlySet<string> = new Set(),
): Promise<Surface> {
  const final = photo.final?.chain === chain ? photo.final : null;
  if (final?.surface && !isGone(final.surface)) return final.surface;
  const [id, entry] = keptWith(photo, chain);
  if (entry?.surface && !isGone(entry.surface)) return entry.surface;
  const spill = entry?.spill ?? final?.spill;
  const back = spill ? await unspill(spill) : null;
  if (back) {
    if (entry && photo.steps.get(id as string) === entry && !photo.dropped) {
      entry.surface = back;
      entry.used = tick();
      scheduleSweep();
    } else if (!entry && final && photo.final === final && !photo.dropped) {
      final.surface = back;
      scheduleSweep();
    } else {
      // Its step or result changed meanwhile: this read's pixels alone.
      retire([back]);
    }
    return back;
  }
  if (photo.failed) {
    throw new OtherFailed(photo.failed);
  }
  // Its run reads, in turn, a photo waiting on it: neither would end.
  if (readsBack(photo, waiters)) {
    throw new Error('These photos show each other in a circle.');
  }
  throw waitingOn(photo);
}

/**
 * Whether `photo`'s steps read, through the photos they read, one of
 * `waiters` (by id). A circle elsewhere on its way is its own run's
 * failure, not theirs.
 */
function readsBack(photo: PhotoState, waiters: ReadonlySet<string>): boolean {
  const seen = new Set<PhotoState>([photo]);
  const reads = (each: PhotoState): boolean =>
    each.jobs.some(
      (job) =>
        job.enabled &&
        jobRefs(job).some((id) => {
          if (waiters.has(id)) return true;
          const ref = photos.get(id);
          if (!ref || seen.has(ref)) return false;
          seen.add(ref);
          return reads(ref);
        }),
    );
  return reads(photo);
}

/**
 * Which result a photo shows (what `keptPixels` and `shownPreview` find):
 * its last step's chain, its file's pixels (`''`) when it has no step's
 * result to show; null when it is not open. A result that can't be
 * worked out again is `stale:` and its chain: its steps no longer have it
 * (a run goes on, or failed: what it showed is kept, or let go for good),
 * or the photos they read show other results now, or one of those can't
 * be worked out again (`seen`: the photos asked on the way, a circle
 * asked once).
 */
export function shownResult(
  photo: PhotoState | undefined,
  seen = new Set<PhotoState>(),
): string | null {
  if (!photo || photo.dropped) return null;
  const final = photo.final;
  if (!final || final.chain === 'source') return '';
  const stale = `${STALE_RESULT}${final.chain}`;
  const index = photo.chains.lastIndexOf(final.chain);
  if (index < 0) return stale;
  if (seen.has(photo)) return final.chain;
  seen.add(photo);
  // Its chain holds what the photos its steps read showed as its run
  // began: as they show now, the same?
  const reads = chainReads.get(photo.chains)?.slice(0, index + 1) ?? [];
  for (const read of reads) {
    for (const [id, was] of read) {
      if (photoChain(id) !== was) return stale;
      if (isStale(shownResult(photos.get(id), seen))) return stale;
    }
  }
  return final.chain;
}

/**
 * What a step's layers draw from besides their input: the layer a clipping
 * mask (or an instance) reads, drawn alone at the input's size (a new
 * picture the caller closes); what a layer drawn alone looks at (`seen`);
 * and, given, the layers its brushes draw (`art`, else found from `clip`).
 */
export type StepSources = Pick<GpuMaskSources, 'clip' | 'seen'> & {
  art?: GpuContext['art'];
};

/** A step's result: a picture (its input when nothing changed it), the settings so far. */
export type Computed = {
  picture: Picture;
  settings: Settings;
  passthrough: boolean;
  error?: string;
};

/** The renderer of a layer kind on the GPU, or why there is none. */
function rendererOf(kind: string): GpuRenderer<PropSchema> | null {
  if (kind === 'board') return null;
  const render = gpuRenderers[kind as Exclude<LayerKind, 'board'>];
  if (render) return render as unknown as GpuRenderer<PropSchema>;
  const why = NOT_ON_GPU_YET[kind as keyof typeof NOT_ON_GPU_YET];
  throw new Error(
    why
      ? `The layer “${kind}” is not on the GPU engine yet: it ${why}.`
      : `Unknown layer "${kind}".`,
  );
}

/**
 * One step's layers on `input` (a board's own step draws nothing: its
 * board is the pipeline's), at `scale` of full size, each laid over what
 * is under it as a step lays it: through its mask (one that doesn't read
 * its own), its colors cleaned along the mask's soft edge when asked, at
 * its opacity and blend. A new picture, or `input` itself; a failure
 * gives the input back with the error.
 */
export async function computeStep(
  device: GPUDevice,
  input: Picture,
  step: StepJob,
  inherited: Settings,
  tell: Telling,
  others: Map<string, OtherPhoto | null>,
  scale: number,
  sources: StepSources,
  under: Picture | null = null,
): Promise<Computed> {
  const { status } = tell;
  if (!step.enabled) {
    return { picture: input, settings: inherited, passthrough: true };
  }
  const context: GpuContext = {
    ...inherited,
    device,
    scale,
    status,
    progress: tell.progress,
    check: tell.check,
    photo: (id) => (others.has(id) ? (others.get(id) ?? null) : null),
    under,
    asset: (id) => assetPicture(device, id),
    layer: sources.clip,
    art: sources.art ?? brushArt(device, step, input, sources),
  };
  let current = input;
  try {
    for (const layer of step.layers) {
      const spec = getLayerSpec(layer.kind);
      if (!spec) throw new Error(`Unknown layer "${layer.kind}".`);
      const render = rendererOf(layer.kind);
      if (!render) continue;
      const props = normalizeProps(layerSchema(spec), layer.props);
      let out = await render(current, props, context);
      if (spec.role === 'pixel' && out !== current) {
        const mask =
          isMaskable(spec) && !spec.ownMask
            ? await gpuMaskOf(
                device,
                props as unknown as MaskValues,
                current,
                status,
                {
                  clip: sources.clip,
                  asset: (id) => assetPicture(device, id),
                  seen: sources.seen,
                  // What a layer that draws something drew, alone; whose
                  // mask it is, so a live area's shapes sampled from it
                  // don't read it as another layer.
                  ...(spec.overlay ? { own: out } : {}),
                  self: step.id,
                },
              )
            : null;
        try {
          if (mask && Number(props.maskDecontaminate) > 0) {
            const clean = await decontaminatedPicture(
              device,
              out,
              mask,
              Number(props.maskDecontaminate),
            );
            if (clean !== out) closePicture(device, out);
            out = clean;
          }
          const shown = blendPictures(
            device,
            current,
            out,
            Number(props.opacity),
            String(props.blend),
            spec.overlay,
            mask,
            { seed: dissolveSeed(layer.id), scale },
          );
          if (shown !== out) closePicture(device, out);
          out = shown;
        } finally {
          if (mask) closePicture(device, mask);
        }
      }
      if (out !== current && current !== input) closePicture(device, current);
      current = out;
    }
    return {
      picture: current,
      settings: {
        output: context.output,
        split: context.split,
        pdf: context.pdf,
        artboards: context.artboards,
      },
      passthrough: current === input,
    };
  } catch (error) {
    if (current !== input) closePicture(device, current);
    // Replaced, or reading a photo between results: nothing to show.
    if (keepsNothing(error)) throw error;
    return {
      picture: input,
      settings: inherited,
      passthrough: true,
      error: message(error),
    };
  }
}

/**
 * What each step's chain read of the photos it reads: their ids and
 * results (`photoChain`), by the chains `chainsOf` made.
 */
const chainReads = new WeakMap<string[], [string, string][][]>();

/**
 * Whether the photos steps up to `index` read show what they showed when
 * the photo's chains were made: else those chains name results this work
 * can't read any more, and it waits for the run of the photo that shows
 * another (`Waiting`; the photo's own next run makes them anew).
 */
export function holdReads(photo: PhotoState, index: number) {
  const reads = chainReads.get(photo.chains)?.slice(0, index + 1) ?? [];
  for (const read of reads) {
    for (const [id, was] of read) {
      if (photoChain(id) !== was) throw waitingOn(photos.get(id));
    }
  }
}

/** Chains of every step: each covers the step, the ones before it, and the photos it reads. */
export function chainsOf(steps: StepJob[]): string[] {
  let chain = 'source';
  const reads: [string, string][][] = [];
  const chains = steps.map((step) => {
    const refs = step.enabled ? jobRefs(step) : [];
    const read = refs.map((id): [string, string] => [id, photoChain(id)]);
    reads.push(read);
    chain = hashString(
      chain + stableStringify(step) + read.map(([, of]) => of).join(','),
    );
    return chain;
  });
  chainReads.set(chains, reads);
  return chains;
}

/**
 * The pixels after step `index` (−1 is the source) of the photo's last run,
 * computed from the closest step still kept. Steps already computed for this
 * chain keep their report; only the pixels come back.
 */
export function pixelsAt(
  photo: PhotoState,
  index: number,
  work: Work,
): Promise<Node> {
  if (index < 0) {
    return sourceOf(photo).then((surface) => ({
      surface,
      settings: NO_SETTINGS,
    }));
  }
  const step = photo.jobs[index];
  const chain = photo.chains[index];
  const entry = photo.steps.get(step.id);
  if (entry?.chain === chain && entry.surface && !isGone(entry.surface)) {
    entry.used = tick();
    return Promise.resolve({
      surface: entry.surface,
      settings: entry.settings,
    });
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
  // Whoever started the computation, this work reports the step, once
  // its thumbnail is read back.
  return job.then(
    (node) => {
      const done = photo.steps.get(step.id);
      const report = work.report;
      if (report && done?.chain === chain && work.live()) {
        done.report.then(
          (each) => {
            if (work.live()) report(each);
          },
          // Its run waits on it and fails (`run.ts`).
          () => {},
        );
      }
      return node;
    },
    (error) => {
      // Started by a run that was replaced: it ends without the step, or
      // after keeping it. This work, still wanted and of the same steps,
      // takes it from there, unless the photos they read changed since.
      const same = photo.chains[index] === chain;
      if (error === STALE && work.live() && !photo.dropped && same) {
        holdReads(photo, index);
        return pixelsAt(photo, index, work);
      }
      throw error;
    },
  );
}

/**
 * `work` for computing the step at `index`, `chain`: what it tells goes
 * out, and it goes on, only while the photo's steps still have it there.
 * A newer run that changed something above it (a slider over a long
 * layer) keeps it; one that changed it or what is under it, or removed
 * it, stops it at its next piece (`RenderContext.check`), however far it
 * got, rather than at its end.
 */
export function stepWork(
  photo: PhotoState,
  index: number,
  chain: string,
  work: Work,
): Work {
  const wanted = () => photo.chains[index] === chain && !photo.dropped;
  // What its chain holds of the photos the steps read.
  const reads = wanted()
    ? new Map(
        chainReads
          .get(photo.chains)
          ?.slice(0, index + 1)
          .flat(),
      )
    : undefined;
  return {
    ...work,
    reads,
    status: (text) => {
      if (wanted()) work.status(text);
    },
    progress: (done, total) => {
      if (wanted()) work.progress?.(done, total);
    },
    check: () => {
      if (!wanted()) throw STALE;
    },
  };
}

/** A step's result, kept: its input's surface when it passed it through, else a new one. */
type ComputedNode = {
  surface: Surface;
  settings: Settings;
  passthrough: boolean;
  error?: string;
  /** A board's own picture after its last job, when asked to keep it (`BoardRun`). */
  board?: BoardSoFar;
};

const keptAs = (
  device: GPUDevice,
  input: Node,
  computed: Computed,
): ComputedNode => ({
  surface:
    computed.picture === pictureOf(input.surface)
      ? input.surface
      : surfaceOf(device, computed.picture),
  settings: computed.settings,
  passthrough: computed.passthrough,
  error: computed.error,
});

/**
 * `work` for what a step reads drawn alone (what it clips by, an
 * instance's layer), and why the first of it couldn't be drawn: the step
 * is then drawn without it, and says so as its own.
 */
function failingIn(work: Work): { work: Work; why: () => string | undefined } {
  let first: string | undefined;
  return {
    work: {
      ...work,
      failed: (_stepId, why) => {
        first ??= why;
      },
    },
    why: () => first,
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
  under: Picture | null = null,
): Promise<ComputedNode> {
  if (!work.live()) throw STALE;
  const told = (computed: ComputedNode): ComputedNode => {
    if (computed.error) work.failed?.(step.id, computed.error);
    return computed;
  };
  const sources = failingIn(work);
  const refs = step.enabled ? photoRefs(step.layers) : [];
  const others = new Map<string, OtherPhoto | null>();
  const handles: ReturnType<typeof otherPhoto>[] = [];
  try {
    try {
      for (const id of refs) {
        if (others.has(id)) continue;
        const other = await otherPhotoFor(id, work);
        if (other) handles.push(other);
        others.set(id, other);
      }
    } catch (error) {
      if (keepsNothing(error)) throw error;
      // A photo it reads failed: the step shows why, as its own failure.
      return told({
        surface: input.surface,
        settings: input.settings,
        passthrough: true,
        error: message(error),
      });
    }
    const device = await gpuDevice();
    onDevice(input.surface, device);
    const picture = pictureOf(input.surface);
    const computed = await computeStep(
      device,
      picture,
      step,
      input.settings,
      {
        status: work.status,
        progress: work.progress ?? (() => {}),
        check: work.check ?? (() => {}),
      },
      others,
      scale,
      stepSources(picture, step, sources.work, scale),
      under,
    );
    const kept = keptAs(device, input, computed);
    return told({ ...kept, error: kept.error ?? sources.why() });
  } finally {
    for (const other of handles) other.done();
  }
}

/** A picture's drawn part in 8 bits, cut to where it draws, as a brush or pattern draws it; null when nothing is. */
async function cutArtOf(
  device: GPUDevice,
  picture: Picture,
): Promise<BrushArt | null> {
  const box = await drawnBoxOf(device, picture);
  if (!box) return null;
  const levels = await levelsOf(device, picture, box);
  return {
    bounds: box,
    picture: canvasOfLevels(new ImageData(levels, box.width, box.height)),
  };
}

/**
 * The layers a step's brushes draw, by id, as the step carries them: as
 * vectors when they are shapes and paths, else drawn alone and cut to
 * where they draw (rounded to 8 bits: a brush's art is drawn by the
 * canvas). Each found once a step.
 */
function brushArt(
  device: GPUDevice,
  step: StepJob,
  input: Picture,
  sources: StepSources,
): NonNullable<GpuContext['art']> {
  const found = new Map<string, Promise<BrushArt | null>>();
  const find = async (id: string): Promise<BrushArt | null> => {
    const vector = vectorArt(step.clips?.[id], input);
    if (vector) return vector;
    const drawn = await sources.clip(id);
    if (!drawn) return null;
    try {
      return await cutArtOf(device, drawn);
    } finally {
      closePicture(device, drawn);
    }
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
 * What a step's layers read besides their input: what it clips by, drawn
 * alone on a clear picture the size of `size` (the picture the step sees)
 * at `scale`.
 */
function stepSources(
  size: Picture,
  step: StepJob,
  work: Work,
  scale: number,
): StepSources {
  return {
    clip: async (id) => {
      const jobs = step.clips?.[id];
      if (!jobs?.length) return null;
      const under = await underClip(work, step, jobs[0].id, size);
      if (!under) return drawOnClear(jobs, size, work, scale);
      // Its masks read the picture under it, not what this step sees.
      return reading([under], () =>
        drawOnClear(
          jobs,
          pictureOf(under),
          { ...work, seen: undefined },
          scale,
        ),
      );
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
  size: Picture,
): Promise<Surface | null> {
  const { place } = work;
  if (!place) return null;
  const at = place.jobs.findIndex((job) => job.id === source);
  const own = place.jobs.findIndex((job) => job.id === step.id);
  if (at < 0 || at >= own) return null;
  const { surface } = await place.under(at);
  return surface.width === size.width && surface.height === size.height
    ? surface
    : null;
}

/**
 * `jobs` drawn on a clear picture the size of `under`, the picture they lie
 * on, a board's steps together as `compose` draws them, starting from the
 * output `settings` given: a new picture the caller closes. Their own masks
 * that read a picture (a subject, a live area) read `under`, as they do in
 * the photo, not the clear one. What a clipping mask clips by, an SVG's
 * pictures, traced and baked layers are drawn this way.
 */
export async function drawOnClear(
  jobs: StepJob[],
  under: Picture,
  work: Work,
  scale: number,
  settings: Settings = NO_SETTINGS,
): Promise<Picture> {
  const device = await gpuDevice();
  const clear: Node = {
    surface: surfaceOf(device, emptyPicture(device, under.width, under.height)),
    settings,
  };
  const alone: Work = { ...work, seen: work.seen ?? under };
  try {
    const drawn = await compose(clear, jobs, alone, scale);
    if (drawn.surface !== clear.surface) closeSurface(clear.surface);
    return pictureOf(drawn.surface);
  } catch (error) {
    closeSurface(clear.surface);
    throw error;
  }
}

/** What a knockout board cuts through to (`computeBoard`). */
export type Ground = { floor: Picture | null; bottom: Picture | null };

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
  run: BoardRun = {},
): Promise<ComputedNode> {
  const floor = knocksOut(board) ? await under(floorOf(all)) : null;
  return reading(floor ? [floor.surface] : [], () =>
    computeBoard(
      input,
      board,
      work,
      scale,
      0,
      null,
      {
        floor: floor ? pictureOf(floor.surface) : null,
        bottom: null,
      },
      run,
    ),
  );
}

/**
 * How a photo's board is drawn (`computeBoard`, depth 0): going on from
 * its own picture after its first `at` jobs (`from`, which must be pinned
 * and is never closed here), and keeping its own picture after its last
 * (`keep`), for the board's next step to go on from.
 */
export type BoardRun = {
  from?: { board: BoardSoFar & { surface: Surface }; at: number };
  keep?: boolean;
};

/**
 * Where a photo's board step `index` (the board starting at `start`) can
 * go on from: the step before it on the board, kept for the same chain,
 * when the step is not in a board inside the board (that one is drawn
 * whole).
 */
export function boardSoFarAt(
  jobs: StepJob[],
  chains: string[],
  kept: ReadonlyMap<string, { chain: string; board?: BoardSoFar }>,
  start: number,
  index: number,
): BoardRun['from'] {
  if (index <= start || boardAt(jobs[index], 1)) return undefined;
  const before = kept.get(jobs[index - 1].id);
  const surface = before?.board?.surface;
  if (before?.chain !== chains[index - 1] || !surface || isGone(surface)) {
    return undefined;
  }
  return {
    board: { ...before.board, surface } as BoardSoFar & { surface: Surface },
    at: index - start,
  };
}

/** Whether the photo's step after `index` is on the same board: it may go on from this one's. */
export const boardGoesOn = (jobs: StepJob[], index: number) =>
  Boolean(jobs[index].board) && jobs[index + 1]?.board === jobs[index].board;

/** Index of the first step of the board that step `index` is on. */
export function boardStart(jobs: StepJob[], index: number): number {
  const id = jobs[index].board;
  let start = index;
  while (start > 0 && jobs[start - 1].board === id) start--;
  return start;
}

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

/**
 * A board's steps `jobs`, from its first, drawn onto a see-through picture
 * the size of `base`, styled (its shadows, glows, stroke and overlay drawn
 * from it, `gpu/style.ts`) and blended onto `base` with the board's
 * opacity, blend mode and mask (the first step's `board` layer). Effects
 * on the board touch only what is on it; on a board `from` below, the
 * buffer starts as a copy of `base`, so they change the picture under it.
 * A board inside it (a layer in a layer, `depth` + 1) draws the same way
 * onto its buffer. `around` is what shows under `base` when `base` is a
 * board's buffer (null when `base` is the whole picture). A knockout board
 * cuts through to `ground`: Deep to its `floor` (the photo under its
 * layers), Shallow to the `bottom` of the board it is in (clear when
 * null). `base` must be pinned, and so must the ground.
 */
export async function computeBoard(
  base: Node,
  jobs: StepJob[],
  work: Work,
  scale: number,
  depth = 0,
  around: Picture | null = null,
  ground: Ground = NO_GROUND,
  run: BoardRun = {},
): Promise<ComputedNode> {
  const [first] = jobs;
  // The board's own step, unless a board inside it comes first.
  const owned = !boardAt(first, depth + 1);
  if (owned && !first.enabled) {
    return {
      surface: base.surface,
      settings: base.settings,
      passthrough: true,
    };
  }
  const device = await gpuDevice();
  const basePicture = pictureOf(base.surface);
  const { width, height } = basePicture;
  const below = boardAt(first, depth)?.boardFrom === 'below';
  // Gone on from the board's own picture so far, which its step keeps.
  const resumed = run.from?.board.surface ?? null;
  let buffer: Node;
  // Its steps that couldn't be drawn: those before it went on, said again.
  const undrawn: StepFailure[] = [];
  const tell = (stepId: string, why: string) => {
    undrawn.push({ stepId, why });
    work.failed?.(stepId, why);
  };
  if (run.from && resumed) {
    buffer = { surface: resumed, settings: run.from.board.settings };
    for (const each of run.from.board.failed) tell(each.stepId, each.why);
  } else {
    const start = below
      ? copyOfPicture(device, basePicture)
      : emptyPicture(device, width, height);
    // Made again each run, the same pixels: strokes drawn over the last
    // one that read it are found again (`stroke-cache.ts`).
    samePixels(start, below ? pictureKey(basePicture) : 'clear');
    buffer = { surface: surfaceOf(device, start), settings: base.settings };
  }
  /** Closes a buffer of this computation's own: never the one it went on from. */
  const closeOwn = (surface: Surface) => {
    if (surface !== resumed) closeSurface(surface);
  };
  // What shows under the board: a board that starts as a copy of what is
  // under it already shows it; one in a board sees through that board's
  // buffer to what is under it.
  const seen =
    below || !around
      ? null
      : blendPictures(device, around, basePicture, 100, 'source-over', true);
  const under = below ? around : (seen ?? basePicture);
  // What a layer drawn alone sees (`drawOnClear`) stands for the clear
  // picture under it, so it is the board's own masks' alone: those on it
  // read the board's pixels, as they do in the photo.
  const inside: Work = { ...work, seen: undefined, failed: tell };
  try {
    for (let i = resumed ? (run.from?.at ?? 0) : 0; i < jobs.length; ) {
      const job = jobs[i];
      const inner = boardAt(job, depth + 1);
      let end = i + 1;
      if (inner) {
        while (
          end < jobs.length &&
          boardAt(jobs[end], depth + 1)?.board === inner.board
        ) {
          end++;
        }
      }
      const input = buffer;
      const computed = inner
        ? await computeBoard(
            input,
            jobs.slice(i, end),
            inside,
            scale,
            depth + 1,
            under,
            // A board starting as what is under it starts as `base`.
            { floor: ground.floor, bottom: below ? basePicture : null },
          )
        : await computeWith(input, job, inside, scale, under);
      // Buffers belong to this computation alone (but the one it went on
      // from, which its step keeps): no photo holds them.
      if (computed.surface !== input.surface) closeOwn(input.surface);
      buffer = { surface: computed.surface, settings: computed.settings };
      i = end;
    }
  } catch (failed) {
    closeOwn(buffer.surface);
    throw failed;
  } finally {
    if (seen) closePicture(device, seen);
  }
  // The board's own picture so far, handed back to be kept, else let go
  // with the rest (never the one it went on from).
  const soFar: BoardSoFar | undefined = run.keep
    ? { surface: buffer.surface, settings: buffer.settings, failed: undrawn }
    : undefined;
  const ownBuffer = !soFar && buffer.surface !== resumed;
  const own = owned ? first.layers[0] : undefined;
  const spec = getLayerSpec('board');
  const props = normalizeProps(
    spec ? layerSchema(spec) : {},
    own?.kind === 'board' ? own.props : {},
  );
  let drawn = pictureOf(buffer.surface);
  // Every picture made here but the result, let go at the end.
  const made = new Set<Picture>(ownBuffer ? [drawn] : []);
  const letGo = () => {
    for (const each of made) closePicture(device, each);
  };
  const fail = (failed: unknown): ComputedNode => {
    letGo();
    // Replaced, or reading a photo between results: nothing to keep, the
    // board's own picture so far neither.
    if (keepsNothing(failed)) {
      if (soFar) closeOwn(buffer.surface);
      throw failed;
    }
    work.failed?.(first.id, message(failed));
    return {
      surface: base.surface,
      settings: base.settings,
      passthrough: true,
      ...(soFar ? { board: soFar } : {}),
    };
  };
  // Moved, scaled or bent as one picture (a smart object's transform):
  // the part of it its `source` names, into its box.
  const placement = props.placement as Placement;
  const source = props.source as Rect | undefined;
  if (placement && movesPicture(placement, source)) {
    const part = source ? partOfPicture(device, drawn, source) : drawn;
    made.add(part);
    drawn = placedPicture(device, part, placement, { width, height });
    made.add(drawn);
  }
  let mask: Picture | null;
  const sources = failingIn(work);
  try {
    mask = await gpuMaskOf(
      device,
      props as unknown as MaskValues,
      basePicture,
      work.status,
      {
        ...stepSources(
          basePicture,
          owned ? first : { ...first, clips: {} },
          sources.work,
          scale,
        ),
        asset: (id) => assetPicture(device, id),
        own: drawn,
        self: first.id,
      },
    );
  } catch (failed) {
    // As a step whose mask fails: the board shows its error, not itself.
    return fail(failed);
  }
  // Clipped by a layer that couldn't be drawn: the board says so.
  const clipped = sources.why();
  if (clipped) work.failed?.(first.id, clipped);
  try {
    if (mask) made.add(mask);
    let mixMask = mask;
    if (mask && Number(props.maskDecontaminate) > 0) {
      // Colors along the mask's soft edge from those fully inside.
      drawn = await decontaminatedPicture(
        device,
        drawn,
        mask,
        Number(props.maskDecontaminate),
      );
      made.add(drawn);
    }
    const style = layerStyle(props);
    // As in Photoshop, the mask shapes what is on the layer and the style
    // follows that shape.
    if (style && mask) {
      drawn = keepInsidePicture(device, drawn, mask);
      made.add(drawn);
      mixMask = null;
    }
    // A knockout layer: under where it draws (its Fill opacity aside), the
    // layers below it are cut away to its ground.
    const knockout = knockoutOf(props);
    const backdrop = knockout
      ? knockedOutPicture(
          device,
          basePicture,
          knockout === 'deep' || depth === 0 ? ground.floor : ground.bottom,
          drawn,
        )
      : basePicture;
    if (backdrop !== basePicture) made.add(backdrop);
    if (style) {
      // A layer mixed normally: its effects' blends mix with what is under it.
      drawn = await styledPicture(
        device,
        drawn,
        style,
        String(props.blend) === 'source-over' ? backdrop : null,
      );
      made.add(drawn);
    }
    const blendIf = blendIfOf(props);
    if (blendIf) {
      mixMask = blendIfPicture(device, mixMask, drawn, basePicture, blendIf);
      made.add(mixMask);
    }
    const place = { seed: dissolveSeed(own?.id ?? first.id), scale };
    let picture: Picture;
    if (backdrop !== basePicture) {
      // Drawn on what is left, then faded into the picture as one.
      const full = blendPictures(
        device,
        backdrop,
        drawn,
        100,
        String(props.blend),
        true,
        null,
        place,
      );
      made.add(full);
      picture = mixedPictures(
        device,
        basePicture,
        full,
        Number(props.opacity),
        mixMask,
      );
    } else {
      picture = blendPictures(
        device,
        basePicture,
        drawn,
        Number(props.opacity),
        String(props.blend),
        true,
        mixMask,
        place,
      );
    }
    made.delete(picture);
    letGo();
    return {
      surface: surfaceOf(device, picture),
      settings: buffer.settings,
      passthrough: false,
      ...(soFar ? { board: soFar } : {}),
    };
  } catch (failed) {
    return fail(failed);
  }
}

/**
 * `jobs` drawn over `start` (at full size unless `scale` says less), a
 * board's steps together as a run draws them. `start` must be pinned; the
 * result is `start` itself when nothing changed it, otherwise a new
 * surface the caller closes.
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
  let floor = floorAt === 0 ? start.surface : null;
  try {
    for (let i = 0; i < jobs.length; ) {
      const job = jobs[i];
      let end = i + 1;
      if (job.board) {
        while (end < jobs.length && jobs[end].board === job.board) end++;
      }
      const input = node;
      const ground = { floor: floor ? pictureOf(floor) : null, bottom: null };
      const computed = job.board
        ? await computeBoard(
            input,
            jobs.slice(i, end),
            work,
            scale,
            0,
            null,
            ground,
          )
        : await computeWith(input, job, work, scale);
      if (
        computed.surface !== input.surface &&
        input.surface !== start.surface &&
        input.surface !== floor
      ) {
        closeSurface(input.surface);
      }
      node = { surface: computed.surface, settings: computed.settings };
      i = end;
      if (i === floorAt) floor = node.surface;
    }
  } catch (error) {
    for (const made of new Set([node.surface, floor])) {
      if (made && made !== start.surface) closeSurface(made);
    }
    throw error;
  }
  if (floor && floor !== start.surface && floor !== node.surface) {
    closeSurface(floor);
  }
  return node;
}

/* ---------- a photo's steps ---------- */

/**
 * Every step of the photo's last run that couldn't be drawn, in their
 * order: what a step off a layer said, and what the last step of each layer
 * did, which draws the whole layer.
 */
export async function failuresOf(photo: PhotoState): Promise<StepFailure[]> {
  const { jobs, chains } = photo;
  const said = await Promise.all(
    jobs.map(async (job, index) => {
      if (boardGoesOn(jobs, index)) return [];
      const kept = photo.steps.get(job.id);
      const report =
        kept?.chain === chains[index]
          ? await kept.report
          : photo.reports.get(chains[index]);
      return report?.failed ?? [];
    }),
  );
  return said.flat();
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
  const surface = await unspill(entry.spill);
  if (!surface) {
    forgetSpill(entry.spill);
    entry.spill = null;
    return computeAt(photo, index, step, chain, work);
  }
  if (photo.steps.get(step.id) === entry && !photo.dropped) {
    entry.surface = surface;
    entry.used = tick();
    // It counts again: something else may go now.
    scheduleSweep();
  } else {
    // The step changed meanwhile: these pixels are this read's alone.
    retire([surface]);
  }
  if (!work.live()) throw STALE;
  return { surface, settings: entry.settings };
}

async function computeAt(
  photo: PhotoState,
  index: number,
  step: StepJob,
  chain: string,
  work: Work,
): Promise<Node> {
  const first = pointRunStart(photo, index);
  if (first < index) return fusedAt(photo, first, index, work);
  return computeAlone(photo, index, step, chain, work);
}

/** Step `index` computed on its own, on the step before's pixels. */
async function computeAlone(
  photo: PhotoState,
  index: number,
  step: StepJob,
  chain: string,
  work: Work,
): Promise<Node> {
  // A board's step is its board so far, over what is below the board:
  // gone on from the board's own picture after the step before, when kept.
  const start = step.board ? boardStart(photo.jobs, index) : index;
  const input = await pixelsAt(photo, start - 1, work);
  const board = photo.jobs.slice(start, index + 1);
  const from = step.board
    ? boardSoFarAt(photo.jobs, photo.chains, photo.steps, start, index)
    : undefined;
  const run: BoardRun = { from, keep: boardGoesOn(photo.jobs, index) };
  const under = (at: number) => pixelsAt(photo, at - 1, work);
  // A photo its steps read may not read it back (`shownPixels`): that would
  // wait on this very step.
  const id = [...photos].find(([, each]) => each === photo)?.[0];
  const failed: StepFailure[] = [];
  const placed: Work = {
    ...stepWork(photo, index, chain, work),
    failed: (stepId, why) => failed.push({ stepId, why }),
    place: { jobs: photo.jobs, under },
    restoring: id ? new Set([...(work.restoring ?? []), id]) : work.restoring,
  };
  return reading([input.surface, from?.board.surface], async () => {
    const computed = step.board
      ? await computePhotoBoard(input, board, photo.jobs, placed, 1, under, run)
      : await computeWith(input, step, placed, 1);
    const { surface } = computed;
    // Kept even if this run was replaced: the next run may reach the same
    // chain. Only pixels that belong to no step any more are thrown away.
    const belongs = () => photo.chains[index] === chain && !photo.dropped;
    const discard = () => {
      if (surface !== input.surface) closeSurface(surface);
      // The board's own picture may be the one before's: closed unless held.
      retire([computed.board?.surface]);
      return STALE;
    };
    if (!belongs()) throw discard();
    const previous = photo.steps.get(step.id);
    const kept = previous?.chain === chain ? previous : null;
    let report = kept?.report;
    if (!report) {
      const device = await gpuDevice();
      if (!belongs()) throw discard();
      // The thumbnail's picture is made now, from the step's; it is read
      // back and encoded while the steps after this one are computed.
      const thumb = thumbnailFileOf(
        device,
        pictureOf(surface),
        undefined,
        isHdr(photo),
      );
      report = thumb.then((blob) => ({
        stepId: step.id,
        chain,
        width: surface.width,
        height: surface.height,
        thumb: blob,
        passthrough: computed.passthrough,
        ...(failed.length ? { failed } : {}),
      }));
      report.then(
        (each) => remember(photo, each),
        // Its run waits on it and fails (`run.ts`).
        () => {},
      );
    }
    if (!belongs()) throw discard();
    const next: Entry = {
      chain,
      surface,
      settings: computed.settings,
      report,
      used: tick(),
      ...(computed.board ? { board: computed.board } : {}),
    };
    if (previous?.surface) retire([previous.surface]);
    retire([previous?.board?.surface]);
    forgetStepSpill(photo, previous);
    photo.steps.set(step.id, next);
    // Keep memory in check between the steps of a long run.
    scheduleSweep();
    if (!work.live()) throw STALE;
    return { surface, settings: computed.settings };
  });
}

/* ---------- adjustments in a row, as one pass ---------- */

/** A size to ask whether a step is a point pass by: what it is doesn't depend on it. */
const ANY_SIZE = { width: 1, height: 1 };

/** Whether step `index`'s pixels of the photo's last run are in memory. */
function keptAt(photo: PhotoState, index: number): boolean {
  const entry = photo.steps.get(photo.jobs[index].id);
  return (
    entry?.chain === photo.chains[index] &&
    !!entry.surface &&
    !isGone(entry.surface)
  );
}

/**
 * Where the run of point steps (`point-steps.ts`) that ends at `index`
 * starts, going down to the first step whose pixels are kept: `index`
 * itself when the step isn't one or the one under it is kept.
 */
function pointRunStart(photo: PhotoState, index: number): number {
  if (!pointsOf(photo.jobs[index], ANY_SIZE)) return index;
  let first = index;
  while (first > 0 && !keptAt(photo, first - 1)) {
    if (!pointsOf(photo.jobs[first - 1], ANY_SIZE)) break;
    first--;
  }
  return first;
}

/**
 * Steps `first` to `index`, adjustments in a row, computed at full size as
 * one pass (`fusedPicture`), as the preview runs them: a step's own pass
 * and the blend that lays it on (at its opacity) together, the picture
 * read and written once rather than twice a step, and no picture made in
 * between. The same picture as the steps one by one, but for the floats'
 * rounding of the code joined (`fused.ts`: 1.2e-5 after ten).
 *
 * Only `index` keeps its pixels; the steps before it keep their reports,
 * and their pixels are computed again from below when asked for (as when
 * they are let go). Each step's thumbnail is its own: the last one's from
 * the full-size result; those before it from the run's input made the
 * preview's size, its steps run on that, as the preview shows them (a
 * large photo's; a smaller one's at its size), not each from a full-size
 * picture read whole again.
 */
async function fusedAt(
  photo: PhotoState,
  first: number,
  index: number,
  work: Work,
): Promise<Node> {
  const input = await pixelsAt(photo, first - 1, work);
  const jobs = photo.jobs.slice(first, index + 1);
  const chains = photo.chains.slice(first, index + 1);
  const belongs = () =>
    !photo.dropped &&
    chains.every((chain, k) => photo.chains[first + k] === chain);
  return reading([input.surface], async () => {
    const device = await gpuDevice();
    onDevice(input.surface, device);
    const picture = pictureOf(input.surface);
    const steps = jobs.map((job) => pointsOf(job, picture));
    if (steps.some((points) => !points) || !belongs()) {
      // As it stands now: one by one, or stale.
      if (!belongs()) throw STALE;
      const last = photo.jobs[index];
      return computeAlone(photo, index, last, photo.chains[index], work);
    }
    const passes = steps as FusedLayer[][];
    const all = passes.flat();
    const out = all.length ? fusedPicture(device, picture, all) : picture;
    const surface = out === picture ? input.surface : surfaceOf(device, out);
    const { width, height } = surface;
    // The run's input at the preview's size, for the thumbnails before
    // the last, made once when one is wanted.
    let small: Picture | null = null;
    const smallOf = () => {
      if (small) return small;
      const scale = previewScaleOf(picture);
      small =
        scale < 1
          ? scaledPicture(device, picture, scaledSize(picture, scale))
          : picture;
      return small;
    };
    jobs.forEach((job, k) => {
      const chain = chains[k];
      const last = k === jobs.length - 1;
      const previous = photo.steps.get(job.id);
      const same = previous?.chain === chain ? previous : null;
      let report = same?.report;
      if (!report) {
        let thumb: Promise<Blob>;
        if (last) {
          thumb = thumbnailFileOf(device, out, undefined, isHdr(photo));
        } else {
          const base = smallOf();
          const upTo = jobs
            .slice(0, k + 1)
            .flatMap((each) => pointsOf(each, base) ?? []);
          const made = upTo.length ? fusedPicture(device, base, upTo) : base;
          // Its thumbnail's picture is made now; the rest is read back later.
          thumb = thumbnailFileOf(device, made, undefined, isHdr(photo));
          if (made !== base) closePicture(device, made);
        }
        report = thumb.then((blob) => ({
          stepId: job.id,
          chain,
          width,
          height,
          thumb: blob,
          passthrough: passes[k].length === 0,
        }));
        report.then(
          (each) => remember(photo, each),
          // Its run waits on it and fails (`run.ts`).
          () => {},
        );
      }
      // The steps before the last aren't asked for (`pixelsAt` reports
      // the last): their reports go out from here.
      const tell = work.report;
      if (!last && tell) {
        report.then(
          (each) => {
            if (work.live()) tell(each);
          },
          () => {},
        );
      }
      if (previous?.surface && previous.surface !== surface) {
        retire([previous.surface]);
      }
      retire([previous?.board?.surface]);
      // Pixels on the scratch still of this chain stay for reading back.
      const spill = same?.spill;
      if (!spill) forgetStepSpill(photo, previous);
      photo.steps.set(job.id, {
        chain,
        surface: last ? surface : null,
        settings: input.settings,
        report,
        used: tick(),
        ...(spill ? { spill } : {}),
      });
    });
    if (small && small !== picture) closePicture(device, small);
    scheduleSweep();
    if (!work.live()) throw STALE;
    return { surface, settings: input.settings };
  });
}
