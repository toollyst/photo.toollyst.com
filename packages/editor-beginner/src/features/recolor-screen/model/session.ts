import { colorsUsed, type Recolor, recolorFrom, type Step } from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import { useState } from 'react';

type Shift = Required<Pick<Recolor, 'hue' | 'saturation' | 'lightness'>>;

type Session = {
  /** The layers as they were before the first color was tried, and as they are after the last. */
  from: readonly Step[];
  made: readonly Step[];
  /** What it is of: nothing for every layer. */
  of: string;
  /** What each color was turned into, by what it was. */
  into: Readonly<Record<string, string>>;
  shift: Shift;
};

export const NO_SHIFT: Shift = { hue: 0, saturation: 0, lightness: 0 };

/**
 * Colors tried on a design, each from how it was: the list stays as it was
 * found while they are, whatever they become. Changed any other way since
 * (an undo, an agent), it starts again from there.
 */
export function useRecolor(photo: Photo, ids: readonly string[]) {
  const of = ids.join();
  const [session, setSession] = useState<Session | null>(null);
  const now: Session =
    session && session.made === photo.steps && session.of === of
      ? session
      : {
          from: photo.steps,
          made: photo.steps,
          of,
          into: {},
          shift: NO_SHIFT,
        };
  const put = (into: Session['into'], shift: Shift) => {
    const { edit } = usePhotoStore.getState();
    edit(photo.id, (at) =>
      recolorFrom(at, now.from, ids, {
        map: Object.entries(into).map(([from, to]) => ({ from, to })),
        ...shift,
      }),
    );
    const made = usePhotoStore.getState().photos[photo.id]?.steps ?? now.made;
    setSession({ ...now, made, into, shift });
  };
  return {
    colors: colorsUsed({ ...photo, steps: [...now.from] }, ids),
    into: now.into,
    shift: now.shift,
    changed:
      Object.keys(now.into).length > 0 ||
      Object.values(now.shift).some((by) => by !== 0),
    /** One color into another; null puts it back. */
    turn: (from: string, to: string | null) => {
      const { [from]: _was, ...others } = now.into;
      put(
        to === null || to === from ? others : { ...now.into, [from]: to },
        now.shift,
      );
    },
    /** All of those not turned one by one. */
    move: (by: Partial<Shift>) => put(now.into, { ...now.shift, ...by }),
    back: () => put({}, NO_SHIFT),
  };
}
