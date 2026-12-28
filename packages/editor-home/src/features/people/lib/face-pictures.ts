import type { FaceBox, FaceRef } from '@photo/doc';
import { facePicture } from '@photo/editor';

/*
 * The faces' pictures while Home is there: read from the photos as they
 * come on the screen, a few at a time, the last few hundred kept.
 */

export type Face = FaceRef & { box: FaceBox };

const KEPT = 400;
const AT_ONCE = 3;

type Read = {
  picture: Promise<ImageBitmap | null>;
  /** Whoever asked for it: it is read while one of them still wants it. */
  asked: (() => boolean)[];
};

const pictures = new Map<string, Read>();
const waiting: (() => void)[] = [];
let running = 0;

function next() {
  while (running < AT_ONCE) {
    // What came on the screen last is looked at now.
    const each = waiting.pop();
    if (!each) return;
    running++;
    each();
  }
}

/** A face's picture, `size` pixels a side; null when it can't be read. Gone from the screen before its turn, it isn't read. */
export function pictureOfFace(
  { work, face, box }: Face,
  size: number,
  isWanted: () => boolean,
): Promise<ImageBitmap | null> {
  const key = `${work}\n${face}\n${size}`;
  const known = pictures.get(key);
  if (known) {
    // The last asked for stay the longest.
    pictures.delete(key);
    pictures.set(key, known);
    known.asked.push(isWanted);
    return known.picture;
  }
  const asked = [isWanted];
  const picture = new Promise<ImageBitmap | null>((resolve) => {
    const run = () => {
      const read = asked.some((isOn) => isOn())
        ? facePicture(work, box, size).catch(() => null)
        : null;
      if (!read) pictures.delete(key);
      void Promise.resolve(read)
        .then(resolve)
        .finally(() => {
          asked.length = 0;
          running--;
          next();
        });
    };
    waiting.push(run);
  });
  pictures.set(key, { picture, asked });
  for (const [oldest] of pictures) {
    if (pictures.size <= KEPT) break;
    pictures.delete(oldest);
  }
  next();
  return picture;
}
