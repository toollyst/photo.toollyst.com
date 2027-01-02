import { type HowFar, renderEngine, type Size } from '@photo/engine';
import { useEffect, useRef, useState } from 'react';

import { nameOf } from '../model/merge';
import {
  type HeldShot,
  holdShots,
  type Judged,
  judge,
  type MergeAsk,
  type MergedBracket,
  mergeHeld,
  NOT_JUDGED,
  type NotMerged,
  referenceIn,
  screenSide,
  shotsOf,
} from '../model/shots';

/** The photos held small for the dialog, and what they look to be. */
export type Shots = {
  held: HeldShot[];
  /** Each one's picture, by its id. */
  thumbs: ReadonlyMap<string, ImageBitmap>;
  judged: Judged;
  unread: NotMerged[];
  /** An HDR panorama's brackets, merged once while the dialog is open. */
  brackets: Map<string, MergedBracket>;
};

const THUMB = 160;

/** Reads photos for the dialog as it opens, and lets go of them with it. */
export function useShots(ids: readonly string[]) {
  const [shots, setShots] = useState<Shots | null>(null);
  const [done, setDone] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    const over = new AbortController();
    const { signal } = over;
    let letGo = () => {};
    const read = async () => {
      const known = await shotsOf(ids, nameOf);
      const { held, unread } = await holdShots(known.shots, {
        side: screenSide(known.shots.length),
        signal,
        onDone: (count) => !signal.aborted && setDone(count),
      });
      const pictures: ImageBitmap[] = [];
      const brackets = new Map<string, MergedBracket>();
      letGo = () => {
        for (const { shot } of brackets.values()) shot.letGo();
        for (const shot of held) shot.letGo();
        for (const picture of pictures) picture.close();
      };
      if (signal.aborted) return letGo();
      const thumbs = new Map<string, ImageBitmap>();
      for (const { id, key } of held) {
        const picture = await renderEngine.frame(key, 'source', {
          maxSide: THUMB,
        });
        pictures.push(picture);
        thumbs.set(id, picture);
      }
      const judged: Judged = held.length > 1 ? await judge(held) : NOT_JUDGED;
      if (signal.aborted) return letGo();
      setShots({
        held,
        thumbs,
        judged,
        unread: [...known.unread, ...unread],
        brackets,
      });
    };
    read().catch((error) => {
      if (signal.aborted) return;
      setFailed(error instanceof Error ? error.message : String(error));
    });
    return () => {
      over.abort();
      letGo();
    };
  }, [ids]);
  return { shots, done, failed };
}

/** A hand still moving a value: the merge waits for it this long. */
const SETTLE_MS = 120;

export type Preview = {
  picture: ImageBitmap;
  /** As large as the photo made of it will be. */
  size: Size;
  leftOut: NotMerged[];
  /** What it is a picture of. */
  of: readonly HeldShot[];
  ask: MergeAsk;
};

/** The longest side the engine makes; past it the merge is that long. */
const MOST = 16_384;

/** The merge as asked, drawn for the screen anew as that changes: the last asked for, the one before in its place till then. */
export function usePreview(
  shots: Shots | null,
  picked: readonly HeldShot[],
  ask: MergeAsk,
) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** What was last drawn, or couldn't be: anything else is on its way. */
  const [last, setLast] = useState<Pick<Preview, 'of' | 'ask'> | null>(null);
  const isBusy = last?.of !== picked || last.ask !== ask;
  const [far, setFar] = useState<HowFar | null>(null);
  const shown = useRef<ImageBitmap | null>(null);
  useEffect(() => {
    if (!shots) return;
    const over = new AbortController();
    const { signal } = over;
    const timer = setTimeout(async () => {
      try {
        const merge = await mergeHeld(picked, shots.judged, ask, {
          signal,
          kept: shots.brackets,
          onFar: (how) => !signal.aborted && setFar(how),
        });
        try {
          const picture = await renderEngine.frame(merge.key, 'source', {
            maxSide: 2048,
          });
          if (signal.aborted) return picture.close();
          const before = shown.current;
          if (before) requestAnimationFrame(() => before.close());
          shown.current = picture;
          const { reference } = merge;
          const scale = reference.size.height / reference.held.height;
          const long = Math.max(merge.size.width, merge.size.height) * scale;
          const fit = scale * Math.min(1, MOST / long);
          setPreview({
            picture,
            size:
              ask.kind === 'panorama' || ask.kind === 'hdr-panorama'
                ? {
                    width: Math.round(merge.size.width * fit),
                    height: Math.round(merge.size.height * fit),
                  }
                : reference.size,
            leftOut: merge.leftOut,
            of: picked,
            ask,
          });
          setFailed(null);
        } finally {
          merge.letGo();
        }
      } catch (error) {
        if (signal.aborted) return;
        setFailed(error instanceof Error ? error.message : String(error));
      }
      setLast({ of: picked, ask });
      setFar(null);
    }, SETTLE_MS);
    return () => {
      over.abort();
      clearTimeout(timer);
    };
  }, [shots, picked, ask]);
  useEffect(() => () => shown.current?.close(), []);
  return { preview, failed: isBusy ? null : failed, isBusy, far };
}

/** The shot the others are lined up on when none is picked for it. */
export const ownReference = (
  shots: Shots,
  picked: readonly HeldShot[],
  ask: MergeAsk,
) =>
  picked.length
    ? referenceIn(picked, shots.judged.light, { ...ask, reference: null })
    : null;
