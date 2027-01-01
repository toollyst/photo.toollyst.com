import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { translate } from '../../../shared/i18n';
import { going } from '../../../shared/lib/going';
import { allSaid, type Smaller } from '../../../shared/lib/smaller';
import { saver } from '../../../shared/platform';
import {
  DEFAULT_WORK_VIDEO,
  type MadeWorkVideo,
  type WorkVideoHow,
  type WorkVideoSettings,
  workVideo,
} from '../lib/work-video';

/** The photo a video of its making is asked about, and what was set last. */
export const useWorkVideo = create<{
  photoId: string | null;
  settings: WorkVideoSettings;
}>()(() => ({ photoId: null, settings: DEFAULT_WORK_VIDEO }));

/** Asks how long a video of how a photo was made is to be, and the rest of it. */
export const askWorkVideo = (photoId: string | null) =>
  useWorkVideo.setState({ photoId });

/** What isn't as asked: edits left out, a smaller size. */
export function workVideoSaid({
  skipped,
  smaller,
}: MadeWorkVideo): Smaller | undefined {
  const note =
    skipped === 1
      ? '1 edit isn’t in it: what a model drew for it isn’t kept any more.'
      : '{count} edits aren’t in it: what a model drew for them isn’t kept any more.';
  const left = skipped
    ? {
        note: note.replace('{count}', String(skipped)),
        said:
          skipped === 1
            ? translate(
                '1 edit isn’t in it: what a model drew for it isn’t kept any more.',
              )
            : translate(
                '{count} edits aren’t in it: what a model drew for them isn’t kept any more.',
                { count: skipped },
              ),
      }
    : undefined;
  return allSaid(left, smaller);
}

/** Makes the video and saves it, telling how it goes; null when it was stopped, or couldn't be made. */
export function saveWorkVideo(
  photoId: string,
  settings: WorkVideoSettings,
): Promise<MadeWorkVideo | null> {
  return going(
    translate('Making the video…'),
    translate('Couldn’t make the video'),
    async (how: WorkVideoHow) => {
      const made = await workVideo(photoId, settings, how);
      if (!(await saver().save(made.blob, made.name))) return null;
      const said = workVideoSaid(made);
      toast.add({
        type: said ? 'info' : 'success',
        title: translate('The video is saved'),
        description: said?.said,
        timeout: 10_000,
      });
      return made;
    },
  );
}
