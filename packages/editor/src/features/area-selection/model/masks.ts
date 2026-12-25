import { areaLooks, type PhotoDocument } from '@photo/doc';
import {
  type Area,
  type AreaDraw,
  areaLayerIds,
  areaModelItems,
  isAreaAlone,
  renderEngine,
  type SelectionMask,
  type Size,
  stableStringify,
} from '@photo/engine';
import { useEffect, useRef } from 'react';
import { create } from 'zustand';

import {
  areaBytes,
  layerFrame,
  type Photo,
  usePhotoStore,
} from '../../../entities/photo';
import { modelHere, useModelsHere } from '../../../shared/models';
import { useTools } from '../../../shared/tools';
import { settleDrawn } from './by-hand';
import { pushBetween } from './pushed';

/*
 * The mask of what is selected on a photo on the screen: what the line
 * round it is drawn from, and what a press asks. Outlines are drawn at
 * once, whatever the photo is doing. One that looks at the photo's pixels
 * is asked of the render worker, one at a time for a photo: what changes
 * meanwhile (a value dragged, another selection) is asked for once, as it
 * is when the answer is in and the photo rests. A model may run for each,
 * and what was asked is never called back; one that is not on this device
 * is not downloaded only to show a line (`useUndrawn` says so).
 */

type Document = Pick<PhotoDocument, 'steps' | 'groups' | 'area'>;

/** Of the photo as it is, or as an agent proposes it. */
export type MaskOf = 'photo' | 'proposal';

/** A mask, and the selection it is of. */
export type HeldMask = { area: Area; mask: SelectionMask };

/** The masks there are now, by what they are of (`maskKey`). */
export const useHeldMasks = create<Record<string, HeldMask | undefined>>(
  () => ({}),
);

export const maskKey = (photoId: string, of: MaskOf) => `${of} ${photoId}`;

/** Why what is selected has no mask, so no line shows round it. */
export type Undrawn = {
  area: Area;
  why: /** A layer it looks at was removed. */
    | 'gone'
    /** The model that finds it is not on this device. */
    | 'models'
    /** It could not be found, or drawn: it is asked again when the person says so. */
    | 'failed';
  /** The items of the models it takes. */
  items: readonly string[];
};

/** The selections that have none now, by what they are of (`maskKey`). */
export const useUndrawn = create<Record<string, Undrawn | undefined>>(
  () => ({}),
);

/** Whether what is selected on a photo has no mask, and none is on its way. */
export const isUndrawn = (photoId: string, area: Area) =>
  useUndrawn.getState()[maskKey(photoId, 'photo')]?.area === area;

/** A selection being pushed is drawn anew once it has rested this long: its line moves meanwhile. */
const REST_MS = 200;

type Watch = {
  photoId: string;
  of: MaskOf;
  /** What is on the screen now. */
  document: Document | null;
  /** Since when its selection is this one. */
  since: number;
  /** What the mask held was drawn from. */
  drawn: string | null;
  /** What couldn't be drawn, and why: not asked again until the person says so, or it is let go. */
  failed: string | null;
  why: Undrawn['why'];
  asking: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  closed: boolean;
};

const watches = new Map<string, Watch>();

/** Why what a photo (or what is proposed of it) has selected has no mask, while rendering; null when it has one, or it is on its way. */
export const useUndrawnOf = (
  photoId: string,
  of: MaskOf,
  area: Area | null | undefined,
): Undrawn | null =>
  useUndrawn((s) => {
    const undrawn = s[maskKey(photoId, of)];
    return area && undrawn?.area === area ? undrawn : null;
  });

/** A mask already drawn as something was found: of the selection made of it. */
let offered: {
  photoId: string;
  area: Area;
  wanted: string;
  mask: SelectionMask;
} | null = null;

/** Everything a selection's mask is drawn from, by name: another name, another mask. */
const madeOf = (document: Document, area: Area, { width, height }: Size) =>
  `${width}×${height} ${stableStringify(isAreaAlone(area) ? area : areaLooks(document, area))}`;

/** The mask of what is selected now is this one, handed over: it isn't drawn again. */
export function offerMask(photoId: string, area: Area, mask: SelectionMask) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (offered) renderEngine.selections.letGo(offered.mask);
  offered = photo
    ? {
        photoId,
        area,
        wanted: madeOf(photo, area, layerFrame(photo)),
        mask,
      }
    : null;
  if (!offered) renderEngine.selections.letGo(mask);
}

/** The mask offered for a watch, if it is what is wanted. */
function takeOffered(
  { photoId, of }: Watch,
  area: Area,
  wanted: string,
): SelectionMask | null {
  if (of !== 'photo' || offered?.photoId !== photoId) return null;
  const { mask, area: its, wanted: made } = offered;
  offered = null;
  if (its === area && made === wanted) return mask;
  renderEngine.selections.letGo(mask);
  return null;
}

/** Notes that a selection has no mask, and why; the one before it goes: its line and size are not this one's. */
function lose(watch: Watch, area: Area, why: Undrawn['why']) {
  hold(watch, undefined, null);
  const key = maskKey(watch.photoId, watch.of);
  const before = useUndrawn.getState()[key];
  if (before?.area === area && before.why === why) return;
  useUndrawn.setState({ [key]: { area, why, items: areaModelItems(area) } });
}

/** Whether a layer the selection looks at is not there any more. */
function isGone({ steps, groups }: Document, area: Area) {
  return areaLayerIds(area).some(
    (id) => !groups?.[id] && !steps.some((step) => step.id === id),
  );
}

/** Whether the models it takes are on this device; undefined until that is known. */
function modelsHere(area: Area): boolean | undefined {
  const here = areaModelItems(area).map(
    (item) => useModelsHere.getState()[item]?.here,
  );
  return here.includes(undefined) ? undefined : !here.includes(false);
}

function hold(watch: Watch, held: HeldMask | undefined, drawn: string | null) {
  const key = maskKey(watch.photoId, watch.of);
  if (useUndrawn.getState()[key]) useUndrawn.setState({ [key]: undefined });
  const before = useHeldMasks.getState()[key];
  watch.drawn = drawn;
  if (before === held) return;
  useHeldMasks.setState({ [key]: held });
  if (before && before.mask !== held?.mask) {
    renderEngine.selections.letGo(before.mask);
  }
}

async function draw(
  photo: Photo,
  document: Document,
  area: Area,
  frame: Size,
): Promise<SelectionMask> {
  const { selections } = renderEngine;
  // Such an area is drawn as it is written: it looks at nothing.
  if (isAreaAlone(area)) return selections.outline(area as AreaDraw, frame);
  return selections.mask(await areaBytes(photo.id, { ...document, area }));
}

/** Asks for the mask of what is selected now, unless it is there, on its way or has to wait. */
function look(watch: Watch) {
  clearTimeout(watch.timer);
  if (watch.closed || watch.asking) return;
  const { photoId, of, document } = watch;
  const { photos, computing } = usePhotoStore.getState();
  const photo = photos[photoId];
  const area = document?.area;
  if (!photo || !document || !area) {
    // Let go of: selected again, it is looked for again.
    watch.failed = null;
    return hold(watch, undefined, null);
  }
  // The photo's pixels are on their way, or still change under the hand.
  const alone = isAreaAlone(area);
  if (!alone) {
    if (of === 'photo' && computing[photoId]) return;
    if (useTools.getState().dragging) return;
  }
  const frame = layerFrame(photo, document);
  const wanted = madeOf(document, area, frame);
  const held = useHeldMasks.getState()[maskKey(photoId, of)];
  if (held && wanted === watch.drawn) {
    // The same, brought back by Undo or read again.
    if (held.area !== area) hold(watch, { ...held, area }, wanted);
    return;
  }
  const given = takeOffered(watch, area, wanted);
  if (given) {
    hold(watch, { area, mask: given }, wanted);
    settleDrawn(photoId, area, given);
    return;
  }
  // The same as what failed, selected anew or brought back: said of it too.
  if (wanted === watch.failed) return lose(watch, area, watch.why);
  const here = modelsHere(area);
  if (here === undefined) {
    void Promise.all(areaModelItems(area).map(modelHere)).then(
      () => look(watch),
      () => undefined,
    );
    return;
  }
  if (!here) return lose(watch, area, 'models');
  const rest = watch.since + REST_MS - performance.now();
  if (held && rest > 0 && pushBetween(held.area, area)) {
    watch.timer = setTimeout(() => look(watch), rest);
    return;
  }
  watch.asking = true;
  draw(photo, document, area, frame)
    .then(
      (mask) => {
        const now = watch.document;
        const still =
          !watch.closed &&
          now?.area === area &&
          ((now.steps === document.steps && now.groups === document.groups) ||
            madeOf(now, area, frame) === wanted);
        if (!still) {
          renderEngine.selections.letGo(mask);
          return;
        }
        if (!mask.bounds && isGone(document, area)) {
          renderEngine.selections.letGo(mask);
          watch.failed = wanted;
          watch.why = 'gone';
          lose(watch, area, 'gone');
          return;
        }
        hold(watch, { area, mask }, wanted);
        if (of === 'photo') settleDrawn(photoId, area, mask);
      },
      (error: unknown) => {
        console.warn(error);
        const now = watch.document;
        watch.failed = wanted;
        watch.why = isGone(document, area) ? 'gone' : 'failed';
        // Something else is selected by now, or nothing: that is looked at next.
        if (watch.closed || now?.area !== area) return;
        lose(watch, area, watch.why);
      },
    )
    .finally(() => {
      watch.asking = false;
      look(watch);
    });
}

/** Asks again for what couldn't be drawn: Try again. */
export function drawAgain(photoId: string) {
  const watch = watches.get(maskKey(photoId, 'photo'));
  if (!watch) return;
  watch.failed = null;
  look(watch);
}

let hearing = false;

/** Once the worker that kept the masks stopped, they are drawn again; so is what waited for a model that came. */
function hearLost() {
  if (hearing) return;
  hearing = true;
  useModelsHere.subscribe(() => {
    for (const watch of watches.values()) {
      const undrawn = useUndrawn.getState()[maskKey(watch.photoId, watch.of)];
      if (undrawn?.why === 'models') look(watch);
    }
  });
  renderEngine.selections.whenLost(() => {
    for (const watch of watches.values()) {
      useHeldMasks.setState({ [maskKey(watch.photoId, watch.of)]: undefined });
      watch.drawn = null;
      look(watch);
    }
  });
}

/** Keeps the mask of what a photo on the screen has selected (`useHeldMasks`), until closed. */
export function watchMask(photoId: string, of: MaskOf) {
  const key = maskKey(photoId, of);
  const watch: Watch = {
    photoId,
    of,
    document: null,
    since: 0,
    drawn: null,
    failed: null,
    why: 'failed',
    asking: false,
    timer: undefined,
    closed: false,
  };
  watches.set(key, watch);
  hearLost();
  return {
    /** What is on the screen now, or that the photo came to rest. */
    see(document: Document | null) {
      if (watch.document?.area !== document?.area) {
        watch.since = performance.now();
      }
      watch.document = document;
      look(watch);
    },
    close() {
      watch.closed = true;
      clearTimeout(watch.timer);
      hold(watch, undefined, null);
      if (watches.get(key) === watch) watches.delete(key);
    },
  };
}

/**
 * The mask of what `document` (the photo, or what is proposed of it) has
 * selected, for as long as its photo is on the screen; the one before
 * until the next is there. Null when nothing is selected.
 */
export function useSelectionMask(
  photoId: string,
  of: MaskOf,
  document: Document | null,
): HeldMask | null {
  const computing = usePhotoStore((s) => !!s.computing[photoId]);
  const dragging = useTools((s) => s.dragging);
  const watch = useRef<ReturnType<typeof watchMask> | null>(null);

  useEffect(() => {
    const mine = watchMask(photoId, of);
    watch.current = mine;
    return () => {
      watch.current = null;
      mine.close();
    };
  }, [photoId, of]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: looked at again as the photo comes to rest
  useEffect(() => {
    watch.current?.see(document);
  }, [photoId, of, document, computing, dragging]);

  return useHeldMasks((s) => s[maskKey(photoId, of)]) ?? null;
}
