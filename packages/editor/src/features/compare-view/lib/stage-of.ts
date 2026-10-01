import type { Frame } from '../../../entities/photo';

import type { StageImage } from '../ui/stage-image';

/** What the stage shows for a frame: the source's file, or a step's pixels in the worker. */
export const stageOf = (photoId: string, frame: Frame): StageImage =>
  frame.url
    ? {
        width: frame.width,
        height: frame.height,
        url: frame.url,
        thumbUrl: frame.thumbUrl,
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
