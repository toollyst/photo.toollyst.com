import { msg } from '@photo/editor';

/** Why a stroke that copies paints nothing, and what to do. */
export const NO_SOURCE = [
  msg('Say where to copy from first'),
  msg('Hold ⌥ and click there, or press “Set source” and then the place.'),
] as const;

/** The eraser was put down with no model to fill what was painted. */
export const NO_MODEL = [
  msg('Nothing was erased'),
  msg(
    'The model that fills the gap isn’t on this device yet. Take Erase to get it.',
  ),
] as const;

/** More of the photo than the rest of it can fill. */
export const TOO_WIDE = [
  msg('That is more than half of the photo'),
  msg('What is erased is filled from the rest of it. Erase less at once.'),
] as const;

/** As much is moved: too little is left to fill where it was from. */
export const TOO_LARGE = [
  msg('That is more than half of the photo'),
  msg('Where it was is filled from the rest of it. Move less, or copy it.'),
] as const;
