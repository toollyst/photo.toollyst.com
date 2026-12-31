import { renderEngine } from '@photo/engine';

import { openAudio } from './open-audio';
import { openVideo } from './open-video';
import { sayUnread } from './unread-media';

/** What a file dialog takes for the timeline. */
export const MEDIA_ACCEPT =
  'video/*,audio/*,.mp4,.m4v,.mov,.mkv,.webm,.ts,.mts,.m2ts,.mp3,.m4a,.aac,.wav,.flac,.ogg,.oga,.opus,.aif,.aiff,.aifc';

/** Whether a file is a picture that moves, by what is in it: an .mp4 or .webm may hold only a sound. */
async function hasPicture(file: File): Promise<boolean> {
  const media = await renderEngine.openMedia(file);
  const { video } = media.info;
  media.close();
  return !!video;
}

/**
 * Puts video and sound files on a photo's timeline: videos one after
 * another past its last clip, each sound from `at` seconds on. One that
 * can't be read is said by its name. Returns the layers' step ids.
 */
export async function placeMedia(
  photoId: string,
  files: readonly File[],
  at: number,
): Promise<string[]> {
  const placed: string[] = [];
  for (const file of files) {
    let isVideo = !file.type.startsWith('audio/');
    try {
      isVideo = await hasPicture(file);
      placed.push(
        isVideo
          ? (await openVideo(file, file.name, photoId)).stepId
          : await openAudio(file, file.name, photoId, at),
      );
    } catch (error) {
      sayUnread(file.name, error, isVideo ? 'video' : 'sound');
    }
  }
  return placed;
}
