import type { Frame } from '../../../entities/photo';

import type { StageImage } from '../ui/stage-image';

/** What a frame's picture was made from, as the worker names it, without how far or how large it was drawn. */
export const madeFrom = (version: string) => version.split(/[~:]/, 1)[0];

/** What the stage shows for a frame: the source's file, or a step's pixels in the worker. */
export const stageOf = (photoId: string, frame: Frame): StageImage =>
  frame.url
    ? {
        width: frame.width,
        height: frame.height,
        url: frame.url,
        thumbUrl: frame.thumbUrl,
        of: { photoId, chain: madeFrom(frame.version) },
      }
    : {
        width: frame.width,
        height: frame.height,
        thumbUrl: frame.thumbUrl,
        frame: {
          photoId,
          key: frame.key,
          version: frame.version,
          preview: frame.preview,
        },
      };
