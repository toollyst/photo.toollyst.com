import type { ExportSettings } from '@photo/doc';
import { useEffect, useRef, useState } from 'react';

import {
  type ExportEntry,
  photoFiles,
  pictureMark,
} from '../../../features/download-image';
import { targetOf } from '../model/targets';

/** One photo's file as it would be exported now. */
export type Made = {
  name: string;
  /** How many files it makes, this the first. */
  count: number;
  width: number;
  height: number;
  bytes: number;
  picture: ImageBitmap | null;
};

/** A hand still moving a value: the file waits for it. */
const SETTLE_MS = 200;
/** As large as the picture is drawn. */
const SHOWN = 1600;

/** The file's own picture, no larger than it shows; null for a video. */
async function pictureOf(blob: Blob): Promise<ImageBitmap | null> {
  const whole = await createImageBitmap(blob).catch(() => null);
  if (!whole) return null;
  const scale = SHOWN / Math.max(whole.width, whole.height);
  if (scale >= 1) return whole;
  const small = await createImageBitmap(whole, {
    resizeWidth: Math.max(1, Math.round(whole.width * scale)),
    resizeHeight: Math.max(1, Math.round(whole.height * scale)),
    resizeQuality: 'high',
  });
  whole.close();
  return small;
}

async function make(
  id: string,
  settings: ExportSettings,
  index: number,
  several: boolean,
): Promise<Made> {
  const target = await targetOf(id);
  try {
    const mark = await pictureMark(settings);
    const runOf = (each: ExportSettings) => ({
      settings: each,
      how: { index, mark, several, used: new Set<string>() },
    });
    // What no browser shows (a TIFF) is seen as a picture of the same pixels.
    const isSeen = settings.format !== 'tiff';
    const [files, seen] = await photoFiles(target, [
      runOf(settings),
      ...(isSeen
        ? []
        : [
            runOf({
              ...settings,
              format: 'png',
              bits: 8 as const,
              colors: null,
              colorSpace: 'srgb' as const,
            }),
          ]),
    ]);
    const [file] = files as ExportEntry[];
    return {
      name: file.name,
      count: files.length,
      width: file.width,
      height: file.height,
      bytes: file.blob.size,
      picture: await pictureOf((isSeen ? file : (seen ?? files)[0]).blob),
    };
  } finally {
    target.close();
  }
}

/**
 * The very file a photo would be exported as with these settings, made
 * again as they change: one at a time, the last asked for next. The one
 * before stays till it is there.
 */
export function useMade(
  id: string,
  settings: ExportSettings,
  index: number,
  several: boolean,
) {
  const [made, setMade] = useState<{ id: string; file: Made } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [isMaking, setMaking] = useState(true);
  const last = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    let isAsked = true;
    setMaking(true);
    const timer = setTimeout(() => {
      last.current = last.current.then(async () => {
        if (!isAsked) return;
        try {
          const file = await make(id, settings, index, several);
          if (!isAsked) return file.picture?.close();
          setMade((before) => {
            const old = before?.file.picture;
            if (old) requestAnimationFrame(() => setTimeout(() => old.close()));
            return { id, file };
          });
          setFailed(null);
        } catch (error) {
          if (!isAsked) return;
          setFailed(error instanceof Error ? error.message : String(error));
        }
        setMaking(false);
      });
    }, SETTLE_MS);
    return () => {
      isAsked = false;
      clearTimeout(timer);
    };
  }, [id, settings, index, several]);
  return {
    // Another photo's file says nothing of this one.
    made: made?.id === id ? made.file : null,
    failed: isMaking ? null : failed,
    isMaking,
  };
}
