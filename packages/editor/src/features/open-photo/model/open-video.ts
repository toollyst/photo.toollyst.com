import { placeVideo } from '@photo/doc';
import { renderEngine } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  forgetAssets,
  layerFrame,
  noteStill,
  setAssetOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { deviceTitle } from '../../../shared/host';
import { msg, translate } from '../../../shared/i18n';
import { codecName } from '../../../shared/lib/codec-name';
import { shortenMiddle, stripExtension } from '../../../shared/lib/format';
import { framePng } from '../../../shared/lib/video-frames';
import { openClearPhoto } from './clear-photo';
import { sayUnread } from './unread-media';

/*
 * A video file opened as Photoshop opens one: a document its size, the
 * clip on a video layer and its track on the video timeline; or placed on
 * an open photo, after its last clip. The work refers to the file, never
 * a copy of it; the frame the layer shows on the photo is the clip's first.
 */

/**
 * Puts `file` on photo `onto`, or on a new canvas its size. Its photo id
 * and the video layer's step id. Throws when the device can't read it.
 */
export async function openVideo(
  file: Blob,
  name: string,
  onto?: string,
): Promise<{ photoId: string; stepId: string }> {
  const media = await renderEngine.openMedia(file);
  const ids: string[] = [];
  try {
    const { video, duration, mute } = media.info;
    if (!video?.width || !video.height || !(duration > 0)) {
      throw new Error('This video has no picture.');
    }
    const first = await media.still(0);
    const still = await framePng(first);
    first.close();
    const stillId = addAsset(still);
    const videoId = addAsset(file);
    ids.push(stillId, videoId);
    noteStill(stillId, videoId, 0);
    if (file instanceof File) {
      setAssetOrigin(videoId, { file, part: { kind: 'whole' } });
    }
    const title = stripExtension(name) || msg('Video');
    const photoId = onto ? onto : (await openClearPhoto(video, title)).id;
    const { edit, openWith } = usePhotoStore.getState();
    const stepId = (onto ? edit : openWith)(photoId, (now, others) =>
      placeVideo(
        now,
        {
          videoId,
          stillId,
          video: { ...video, duration },
          frame: layerFrame(now),
          name: title,
        },
        others,
      ),
    );
    if (!stepId) throw new Error('The video couldn’t go on the photo.');
    if (mute) {
      toast.add({
        type: 'info',
        title: translate('{name} is silent here', {
          name: shortenMiddle(name),
        }),
        description: translate('{device} can’t play its sound ({codec}).', {
          device: translate(deviceTitle()),
          codec: codecName(mute),
        }),
      });
    }
    return { photoId, stepId };
  } catch (error) {
    forgetAssets(ids);
    throw error;
  } finally {
    media.close();
  }
}

/** Opens video files as new photos, each its clip. Returns their photo ids. */
export async function openVideoFiles(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    try {
      ids.push((await openVideo(file, file.name)).photoId);
    } catch (error) {
      sayUnread(file.name, error, 'video');
    }
  }
  return ids;
}
