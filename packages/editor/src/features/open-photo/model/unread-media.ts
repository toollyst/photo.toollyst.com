import { MediaCodecError } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { deviceTitle } from '../../../shared/host';
import { msg, translate } from '../../../shared/i18n';
import { codecName } from '../../../shared/lib/codec-name';
import { shortenMiddle } from '../../../shared/lib/format';

/** Says a video or a sound couldn't be opened, and what would be: by its codec, where that is why. */
export function sayUnread(
  name: string,
  error: unknown,
  kind: 'video' | 'sound',
) {
  const device = translate(deviceTitle());
  const codec =
    error instanceof MediaCodecError ? codecName(error.codec) : null;
  const saying =
    kind === 'video'
      ? {
          codec: msg(
            '{device} can’t play {codec}. Save it as H.264 (MP4) and try again.',
          ),
          file: msg('{device} can’t play this video. Try an MP4 or WebM file.'),
        }
      : {
          codec: msg(
            '{device} can’t play {codec}. Save it as MP3 or WAV and try again.',
          ),
          file: msg(
            '{device} can’t play this sound. Try an MP3, M4A or WAV file.',
          ),
        };
  const description = codec
    ? translate(saying.codec, { device, codec })
    : translate(saying.file, { device });
  toast.add({
    type: 'error',
    title: translate("Couldn't open {name}", { name: shortenMiddle(name) }),
    description,
  });
}
