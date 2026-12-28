import type { PrintPhoto } from '@photo/doc';
import { useEffect, useRef, useState } from 'react';

import {
  type Page,
  PageMaker,
  type PhotoGiver,
  printPhotosOf,
} from '../../../features/print-photos';
import { thumbOf } from '../model/page-thumbs';
import { targetOf } from '../model/targets';

/** The photos as pages lay them out: how large each is, what its words can say. Null until they are read. */
export function usePagePhotos(ids: readonly string[]) {
  const [photos, setPhotos] = useState<ReadonlyMap<string, PrintPhoto> | null>(
    null,
  );
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let isAsked = true;
    printPhotosOf(ids).then(
      (read) =>
        isAsked && setPhotos(new Map(read.map((photo) => [photo.id, photo]))),
      (error) =>
        isAsked &&
        setFailed(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      isAsked = false;
    };
  }, [ids]);
  return { photos, failed };
}

/** What draws pages for the screen: soon, from the small pictures kept; then as they will be. */
export type Makers = { rough: PageMaker; sharp: PageMaker };

/** One of each while the photos are the same, let go of with what shows them. */
export function useMakers(photos: readonly PrintPhoto[] | null): Makers | null {
  const [makers, setMakers] = useState<Makers | null>(null);
  useEffect(() => {
    if (!photos) return;
    const of = (give: PhotoGiver) => new PageMaker(photos, give, true);
    const made = { rough: of(thumbOf), sharp: of(targetOf) };
    setMakers(made);
    return () => {
      made.rough.close();
      made.sharp.close();
    };
  }, [photos]);
  return makers;
}

/** Closes a bitmap once nothing draws from it any more. */
export const letGoSoon = (picture: ImageBitmap | null | undefined) => {
  if (picture) requestAnimationFrame(() => setTimeout(() => picture.close()));
};

export type DrawnView = {
  page: Page;
  picture: ImageBitmap;
  /** Drawn from the photos themselves, not the small pictures kept of them. */
  isSharp: boolean;
};

/** The page looked at is drawn first: small ones wait for it. */
let large: Promise<unknown> = Promise.resolve();
export const afterLarge = () => large;

/**
 * A page's picture, drawn anew as it changes: one at a time, the last
 * asked for next, the one before in its place till then.
 */
export function useDrawnPage(page: Page | null, makers: Makers | null) {
  const [drawn, setDrawn] = useState<DrawnView | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [isDrawing, setDrawing] = useState(true);
  const last = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (!page || !makers) return;
    const over = new AbortController();
    const { signal } = over;
    setDrawing(true);
    const show = async (maker: PageMaker, isSharp: boolean) => {
      const picture = await maker.draw(page, (on) => on.picture(), signal);
      if (signal.aborted) return picture.close();
      setDrawn((before) => {
        letGoSoon(before?.picture);
        return { page, picture, isSharp };
      });
      setFailed(null);
    };
    last.current = last.current.then(async () => {
      if (signal.aborted) return;
      try {
        const { rough, sharp } = makers;
        if (!sharp.isReady(page)) await show(rough, false).catch(() => {});
        if (signal.aborted) return;
        await show(sharp, true);
      } catch (error) {
        if (signal.aborted) return;
        setFailed(error instanceof Error ? error.message : String(error));
      }
      if (!signal.aborted) setDrawing(false);
    });
    large = last.current;
    return () => over.abort();
  }, [page, makers]);
  return { drawn, failed: isDrawing ? null : failed, isDrawing };
}
