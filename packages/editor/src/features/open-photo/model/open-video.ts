import { placeVideo } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  addAsset,
  forgetAssets,
  layerFrame,
  setAssetOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { deviceTitle } from '../../../shared/host';
import { msg, translate } from '../../../shared/i18n';
import { shortenMiddle, stripExtension } from '../../../shared/lib/format';
import { framePng, readVideo } from '../../../shared/lib/video-frames';
import { openClearPhoto } from './clear-photo';

/*
 * A video file opened as Photoshop opens one: a document its size, the
 * clip on a video layer and its track on the video timeline; or placed on
 * an open photo, after its last clip. The work refers to the file, never
 * a copy of it; the frame the layer shows on the photo is the clip's first.
 */

/**
 * Puts `file` on photo `onto`, or on a new canvas its size. Its photo id
 * and the video layer's step id. Throws when the browser can't read it.
 */
export async function openVideo(
  file: Blob,
  name: string,
  onto?: string,
): Promise<{ photoId: string; stepId: string }> {
  const reader = await readVideo(file);
  const ids: string[] = [];
  try {
    if (!reader.width || !reader.height) {
      throw new Error('This video has no picture.');
    }
    const first = await reader.frameAt(0);
    const still = await framePng(first);
    first.close();
    const stillId = addAsset(still);
    const videoId = addAsset(file);
    ids.push(stillId, videoId);
    if (file instanceof File) {
      setAssetOrigin(videoId, { file, part: { kind: 'whole' } });
    }
    const title = stripExtension(name) || msg('Video');
    const photoId = onto ? onto : (await openClearPhoto(reader, title)).id;
    const { edit, openWith } = usePhotoStore.getState();
    const stepId = (onto ? edit : openWith)(photoId, (now, others) =>
      placeVideo(
        now,
        {
          videoId,
          stillId,
          video: {
            width: reader.width,
            height: reader.height,
            duration: reader.duration,
          },
          frame: layerFrame(now),
          name: title,
        },
        others,
      ),
    );
    if (!stepId) throw new Error('The video couldn’t go on the photo.');
    return { photoId, stepId };
  } catch (error) {
    forgetAssets(ids);
    throw error;
  } finally {
    reader.close();
  }
}

/** Opens video files as new photos, each its clip. Returns their photo ids. */
export async function openVideoFiles(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const file of files) {
    try {
      ids.push((await openVideo(file, file.name)).photoId);
    } catch {
      toast.add({
        type: 'error',
        title: translate("Couldn't open {name}", {
          name: shortenMiddle(file.name),
        }),
        description: translate(
          '{device} can’t play this video. Try an MP4 or WebM file.',
          { device: translate(deviceTitle()) },
        ),
      });
    }
  }
  return ids;
}
