import { holdsPhotos } from '@photo/doc';
import {
  follow,
  type Photo,
  stepPictureSoon,
  translate,
  useStepPictureNow,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import type { PointerEvent } from 'react';

import { isBlankBottom, useBlankBottom } from '../model/stage/counted-picture';
import { meanAt, type Rgb } from './mean-color';
import type { Place } from './stage/stage-places';

/*
 * Reading the color a layer is given at a place of the photo, for the tools
 * that press there: at once from the picture the window has, or as soon as
 * it is drawn when that is still on its way (a tool just taken, an edit
 * under the layer just made), and no longer than that.
 */

/** What a press reads. */
export type Read =
  | {
      /** Null where nothing of the picture is. */
      color: Rgb | null;
    }
  /** There is no photo under the layers: the photo's own values are of a bare canvas. */
  | 'blank'
  /** The picture can't be drawn. */
  | 'failed';

/** The color a press read; null where there is none, and why is said. `blank`: what of the photo's own is on the bare canvas, and what to do. */
export function colorRead(read: Read, blank: string): Rgb | null {
  const say = (title: string, description?: string) => {
    toast.add({ type: 'info', title, description });
    return null;
  };
  if (read === 'blank') {
    return say(translate('There is no photo under what you see'), blank);
  }
  if (read === 'failed') {
    return say(translate('The color there couldn’t be read'));
  }
  return read.color ?? say(translate('Nothing of the photo is there'));
}

export type StepColor = {
  /** The picture that comes into the layer, the last while the next is drawn. */
  picture: ImageBitmap | null;
  /** Whether that is of a bare canvas; null until it is known. */
  blank: boolean | null;
  read: (place: Place) => Read | Promise<Read>;
};

/** `into`: the step whose picture is read. `own`: for the photo's own values, which a bare canvas has no use for. */
export function useStepColor(
  photo: Photo,
  into: string,
  own: boolean,
): StepColor {
  const { picture, now } = useStepPictureNow(photo.id, into);
  const bare = useBlankBottom(photo.id, holdsPhotos(photo), own);
  const blank = own ? bare : false;
  return {
    picture,
    blank,
    read(place) {
      if (blank) return 'blank';
      const here = now();
      if (here && blank === false) return { color: meanAt(here, place) };
      return Promise.all([
        own ? isBlankBottom(photo) : false,
        stepPictureSoon(photo.id, into),
      ]).then(
        ([blank, soon]): Read => {
          try {
            if (blank) return 'blank';
            return soon ? { color: meanAt(soon, place) } : 'failed';
          } finally {
            soon?.close();
          }
        },
        (): Read => 'failed',
      );
    },
  };
}

/**
 * Follows a press on the photo that has to know the color there first.
 * `take`: what is dragged from it, or null (why is said there) when nothing
 * can be. `busy` while the color isn't here.
 */
export function followColor<Taken>(
  event: PointerEvent,
  read: Read | Promise<Read>,
  {
    take,
    busy,
    start,
    move,
    end,
    of,
  }: {
    take: (read: Read) => Taken | null;
    busy: (busy: boolean) => void;
    start?: (taken: Taken) => void;
    move: (taken: Taken, moved: globalThis.PointerEvent) => void;
    end?: (done: boolean) => void;
    of: readonly string[];
  },
) {
  let taken: Taken | null = null;
  let over = false;
  const began = (read: Read) => {
    taken = take(read);
    return taken !== null;
  };
  let until: Promise<boolean> | undefined;
  if (read instanceof Promise) {
    busy(true);
    until = read.then((read) => {
      busy(false);
      // Escaped meanwhile, nothing is said of it any more.
      return !over && began(read);
    });
  } else if (!began(read)) return;
  follow(event, {
    live: true,
    of,
    until,
    start: () => taken !== null && start?.(taken),
    move: (moved) => {
      if (taken !== null) move(taken, moved);
    },
    end: (done) => {
      over = true;
      busy(false);
      if (taken !== null) end?.(done);
    },
  });
}
