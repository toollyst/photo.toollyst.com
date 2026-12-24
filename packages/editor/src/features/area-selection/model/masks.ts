import { areaLooks, type PhotoDocument } from '@photo/doc';
import {
  type Area,
  type AreaDraw,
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
 * and what was asked is never called back.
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
  /** What couldn't be drawn: not asked again. */
  failed: string | null;
  asking: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  closed: boolean;
};

const watches = new Map<string, Watch>();

/** Selections whose mask couldn't be drawn (what one looks at is gone, say). */
const undrawable = new WeakSet<Area>();
export const isUndrawable = (area: Area) => undrawable.has(area);

/** Everything a selection's mask is drawn from, by name: another name, another mask. */
const madeOf = (document: Document, area: Area, { width, height }: Size) =>
  `${width}×${height} ${stableStringify(isAreaAlone(area) ? area : areaLooks(document, area))}`;

function hold(watch: Watch, held: HeldMask | undefined, drawn: string | null) {
  const key = maskKey(watch.photoId, watch.of);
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
  if (!photo || !document || !area) return hold(watch, undefined, null);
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
  if (wanted === watch.failed) return;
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
        hold(watch, { area, mask }, wanted);
        if (of === 'photo') settleDrawn(photoId, area, mask);
      },
      () => {
        watch.failed = wanted;
        undrawable.add(area);
        // Whoever waits for it is told there is none.
        useHeldMasks.setState({});
      },
    )
    .finally(() => {
      watch.asking = false;
      look(watch);
    });
}

let hearing = false;

/** Once the worker that kept the masks stopped, they are drawn again. */
function hearLost() {
  if (hearing) return;
  hearing = true;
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
