import { placeAudio } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  forgetAssets,
  setAssetOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { deviceTitle } from '../../../shared/host';
import { msg, translate } from '../../../shared/i18n';
import { decodeAudio } from '../../../shared/lib/audio';
import { shortenMiddle, stripExtension } from '../../../shared/lib/format';

/*
 * A sound file put on a photo's video timeline, as Photoshop's Add Audio:
 * an audio layer of the file, its clip after the last sound's. The work
 * refers to the file, never a copy of it.
 */

/** Puts `file` on photo `photoId`. The audio layer's step id; throws when the browser can't play it. */
export async function openAudio(
  file: Blob,
  name: string,
  photoId: string,
): Promise<string> {
  const sound = await decodeAudio(file);
  const audioId = addAsset(file);
  if (file instanceof File) {
    setAssetOrigin(audioId, { file, part: { kind: 'whole' } });
  }
  const stepId = usePhotoStore.getState().edit(photoId, (now, others) =>
    placeAudio(
      now,
      {
        audioId,
        duration: Math.round(sound.duration * 1000) / 1000,
        name: stripExtension(name) || msg('Audio'),
      },
      others,
    ),
  );
  if (!stepId) {
    forgetAssets([audioId]);
    throw new Error('The sound couldn’t go on the photo.');
  }
  return stepId;
}

/** Puts sound files on the photo shown, each its audio layer. */
export async function openAudioFiles(files: File[]) {
  for (const file of files) {
    const name = shortenMiddle(file.name);
    const photoId = usePhotoStore.getState().activeId;
    if (!photoId) {
      toast.add({
        type: 'info',
        title: translate('Open a photo first'),
        description: translate(
          'Then drop {name} again to put its sound on the video.',
          { name },
        ),
      });
      continue;
    }
    try {
      await openAudio(file, file.name, photoId);
    } catch {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", { name }),
        description: translate(
          '{device} can’t play this sound. Try an MP3, M4A or WAV file.',
          { device: translate(deviceTitle()) },
        ),
      });
    }
  }
}
