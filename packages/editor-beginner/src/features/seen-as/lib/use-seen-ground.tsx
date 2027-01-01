'use client';

import {
  type LoadedLines,
  layerLines,
  linesToLoad,
  onlyPicture,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  pictureAspect,
  pictureWithSoon,
  type StageGround,
  useStageView,
} from '@photo/editor';
import { previewScaleOf } from '@photo/engine';
import { useEffect, useMemo, useState } from 'react';

import { useSoonPicture } from '../../../shared/lib/use/use-soon-picture';
import { type SeenWay, useSeenWay } from '../../../shared/model/stage/seen-as';
import { LinesPicture, OnlyPicture, PixelsPicture } from '../ui/pictures';

type Way<Of> = Extract<SeenWay, { of: Of }>;

/** What a photo is drawn from: another is another picture. */
const drawnFrom = ({ id, steps, groups, layout }: Photo) => [
  id,
  steps,
  groups,
  layout?.ppi,
];

/** Only some layers: by themselves on the checkerboard, or over the photo. */
function useOnly(photo: Photo, way: Way<'only'> | null): StageGround | null {
  const { id: photoId, source } = photo;
  /** Looked at closer than the screen's copy is: its own pixels. */
  const full = useStageView(
    (s) => (s.zooms[photoId] ?? 0) > previewScaleOf(source),
  );
  const only = way && onlyPicture(photo, way.ids);
  const alone = way && !way.on ? only?.alone : null;
  const drawn = useSoonPicture(
    way && `${alone ? 'alone' : 'on'} ${way.ids.join()}`,
    [...drawnFrom(photo), full],
    async (wanted) => {
      if (!way) return null;
      const picture = await pictureWithSoon(
        photoId,
        (now) => onlyPicture(now, way.ids).document,
        wanted,
        {
          keptOnly: true,
          full,
          ...(alone ? { alone } : {}),
        },
      );
      return picture && { picture };
    },
  );
  return (
    drawn && {
      size: layerFrame(photo),
      picture: <OnlyPicture picture={drawn.picture} clear={!!alone} />,
      at: null,
    }
  );
}

/** Each layer as its lines; a text's letters as soon as its font is there. */
function useLines(photo: Photo, on: boolean): StageGround | null {
  const frame = layerFrame(photo);
  const { width, height } = frame;
  // While they are read again, the letters as they last were.
  const [loaded, setLoaded] = useState<LoadedLines>(() => new Map());
  const { steps, groups } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what the photo's layers are
  useEffect(() => {
    if (!on) return;
    let gone = false;
    const waiting = linesToLoad(photo, { width, height });
    void Promise.all(
      waiting.map(
        async ({ step, load }) =>
          [step.id, await load().catch(() => null)] as const,
      ),
    ).then((all) => {
      if (!gone && all.length) setLoaded(new Map(all));
    });
    return () => {
      gone = true;
    };
  }, [on, steps, groups, width, height]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: what the photo's layers are
  const lines = useMemo(
    () =>
      on ? layerLines(photo, { width, height }, loaded, pictureAspect) : [],
    [on, steps, groups, width, height, loaded],
  );
  if (!on) return null;
  return {
    size: frame,
    picture: <LinesPicture frame={frame} lines={lines} />,
    at: null,
  };
}

/** The photo as the file's pixels are, each a square of its own. */
function usePixels(
  photo: Photo,
  way: Way<'pixels'> | null,
): StageGround | null {
  const { id: photoId } = photo;
  const drawn = useSoonPicture(
    way && String(way.side),
    drawnFrom(photo),
    async (wanted) => {
      if (!way) return null;
      const picture = await pictureWithSoon(
        photoId,
        ({ steps, groups }) => ({ steps, groups }),
        wanted,
        { keptOnly: true, full: true, side: way.side },
      );
      return picture && { picture };
    },
  );
  return (
    drawn && {
      size: layerFrame(photo),
      picture: (
        <PixelsPicture
          photoId={photoId}
          picture={drawn.picture}
          width={layerFrame(photo).width}
        />
      ),
      at: null,
    }
  );
}

/** What the stage shows in place of the photo's own picture; null: that, or the other isn't drawn yet. */
export function useSeenGround(photo: Photo): StageGround | null {
  const way = useSeenWay(photo);
  const only = useOnly(photo, way?.of === 'only' ? way : null);
  const lines = useLines(photo, way?.of === 'lines');
  const pixels = usePixels(photo, way?.of === 'pixels' ? way : null);
  return only ?? lines ?? pixels;
}
