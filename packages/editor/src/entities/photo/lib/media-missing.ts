import { MediaCodecError } from '@photo/engine';

import { deviceTitle } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { codecName } from '../../../shared/lib/codec-name';

/** A video or a sound of a photo whose file isn't here: moved, or renamed. */
export class MediaMissing extends Error {
  constructor() {
    super('A video or a sound of this photo is missing.');
  }
}

/** Why a timeline's video or sound can't be read, for the person; null for another failure. */
export function mediaSaid(error: unknown): string | null {
  if (error instanceof MediaMissing) {
    return translate(
      'A video or a sound on the timeline isn’t where it was. Find its file again, or take it off.',
    );
  }
  return error instanceof MediaCodecError
    ? translate(
        '{device} can’t play {codec}, which a video or a sound on the timeline is kept in.',
        {
          device: translate(deviceTitle()),
          codec: codecName(error.codec),
        },
      )
    : null;
}
