import {
  type BeforeAfterPage,
  type BeforeAfterSettings,
  beforeAfterPage,
  normalizeBeforeAfter,
  type PhotoDocument,
  type Snapshot,
  snapshotLayers,
  statePicture,
} from '@photo/doc';
import { MAX_CANVAS, type Size } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  type FinishedOf,
  failureSaid,
  notDrawnSaid,
  usePhotoStore,
} from '../../../entities/photo';
import { readWorkRecordOf, readWorkSnapshots } from '../../../entities/work';
import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import type { Smaller } from '../../../shared/lib/smaller';
import { saver } from '../../../shared/platform';
import { asOne, type MadeFiles, type MakeHow, OPEN_ONLY, saidOf } from './make';
import { PageMaker } from './page-maker';
import { type PagePhoto, printPhoto } from './page-photos';

/*
 * A photo before and after its edits in one picture (doc's
 * `beforeAfterPage`): the photo as it was opened, on the canvas as it is
 * now (`statePicture`), beside itself. Both are finished as any file is
 * and written once.
 */

const TWO = { before: 'before', after: 'after' };

/** The layers its file came with, which are part of it as it was opened. */
const cameWith = (snapshots: readonly Snapshot[] = []) => {
  const opened = snapshots.find((each) => each.opened);
  return opened ? snapshotLayers(snapshots, opened.id) : null;
};

/** The photo's document as it was opened, on its canvas as it is now. Throws, saying why, when there is none. */
function beforeOf(
  { document }: FinishedOf,
  source: Size,
  snapshots: readonly Snapshot[],
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const state = statePicture(
    { ...document, selection: { kind: 'output' } },
    null,
    { source, use: 'compare', opened: cameWith(snapshots) },
  );
  if ('why' in state) {
    throw new Error(
      translate(
        'Its two pictures don’t lie one on the other: it was bent, or cut by what it shows.',
      ),
    );
  }
  return state.document;
}

/** A photo's two pictures, laid out by `pageOf` and drawn by `maker`. */
export type BeforeAfter = {
  name: string;
  /** `most`: the longest side the picture may be. */
  pageOf: (settings: BeforeAfterSettings, most: number) => BeforeAfterPage;
  maker: PageMaker;
  close: () => void;
};

/** Opens a photo's two pictures to be laid out; closed by whoever asked. */
export async function openBeforeAfter(
  id: string,
  photoOf: MakeHow['photoOf'],
  forScreen = false,
): Promise<BeforeAfter> {
  const { size, facts } = await printPhoto(id);
  const opened: PagePhoto = await photoOf(id);
  try {
    const { finished } = opened;
    const here = usePhotoStore.getState().photos[id];
    const source = here?.source ?? (await readWorkRecordOf(id));
    if (!source) throw new Error('This photo is not there.');
    const snapshots = here
      ? (here.snapshots ?? [])
      : await readWorkSnapshots(id).catch(() => []);
    const before = beforeOf(finished, source, snapshots);
    const maker = new PageMaker(
      [
        { id: TWO.before, size },
        { id: TWO.after, size },
      ],
      async (which) => ({
        finished:
          which === TWO.before
            ? { ...finished, document: { ...finished.document, ...before } }
            : finished,
        close: () => {},
      }),
      forScreen,
    );
    return {
      name: facts.name,
      pageOf: (settings, most) => beforeAfterPage(settings, size, TWO, most),
      maker,
      close() {
        maker.close();
        opened.close();
      },
    };
  } catch (error) {
    opened.close();
    throw error;
  }
}

/** A picture of each photo before and after, a file each. Throws when one can't be made. */
export async function beforeAfterFiles(
  photoIds: readonly string[],
  given: Partial<BeforeAfterSettings> | BeforeAfterSettings,
  how: MakeHow = OPEN_ONLY,
): Promise<MadeFiles> {
  if (!photoIds.length) throw new Error('No photos to compare.');
  const settings = normalizeBeforeAfter(given);
  const files: MadeFiles['files'] = [];
  const names = new Set<string>();
  const said: (Smaller | undefined)[] = [];
  const { format, quality } = settings;
  for (const [index, id] of photoIds.entries()) {
    how.signal?.throwIfAborted();
    const made = await openBeforeAfter(id, how.photoOf);
    try {
      const [file] = await made.maker.draw(
        made.pageOf(settings, MAX_CANVAS),
        async (on) => {
          said.push(notDrawnSaid(on.missing, { photos: photoIds.length > 1 }));
          return on.files([
            {
              toolId: 'layer:encode',
              values: { mode: 'quality', format: `image/${format}`, quality },
            },
          ]);
        },
        how.signal,
      );
      const base = `${made.name}-before-after`;
      let name = base;
      for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base}-${n}`;
      names.add(name.toLowerCase());
      files.push({
        name: `${name}.${format === 'jpeg' ? 'jpg' : 'png'}`,
        blob: file.blob,
      });
    } finally {
      made.close();
    }
    how.onDone?.(index + 1, photoIds.length);
  }
  return {
    files,
    name: 'Before and after',
    pages: files.length,
    ...saidOf(...said),
  };
}

/** The pictures as one file: the only one, or a ZIP of them. Throws when one can't be made. */
export async function beforeAfterPhotos(
  photoIds: readonly string[],
  given: Partial<BeforeAfterSettings> | BeforeAfterSettings,
): Promise<{ blob: Blob; name: string; photos: number; smaller?: Smaller }> {
  const { pages, smaller, ...made } = await beforeAfterFiles(photoIds, given);
  return {
    ...(await asOne(made)),
    photos: pages,
    ...(smaller ? { smaller } : {}),
  };
}

/** Makes them and saves them, saying how it went; what was made, or null when it failed. */
export async function downloadBeforeAfter(
  photoIds: readonly string[],
  settings: Partial<BeforeAfterSettings> | BeforeAfterSettings,
) {
  const progress = toast.add({
    type: 'loading',
    title: translate('Making before and after…'),
    timeout: 0,
  });
  try {
    const made = await holdingLeave('export', () =>
      beforeAfterPhotos(photoIds, settings),
    );
    if (!(await saver().save(made.blob, made.name))) {
      toast.close(progress);
      return made;
    }
    toast.update(progress, {
      type: made.smaller ? 'info' : 'success',
      title: translate('Before and after saved'),
      ...(made.smaller ? { description: made.smaller.said } : {}),
      timeout: made.smaller ? 8000 : 4000,
    });
    return made;
  } catch (error) {
    toast.update(progress, {
      type: 'error',
      title: translate('Couldn’t make before and after'),
      description: failureSaid(
        error,
        translate('Check that the photos are open, then try again.'),
      ),
      timeout: 6000,
    });
    return null;
  }
}
