import {
  type FlatAmounts,
  foundBy,
  PAPER_WHITE_RAW,
  paperDocument,
  setFlatField,
} from '@photo/doc';
import {
  type FlatField,
  type FlatProblem,
  measureFlatField,
  turnedField,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  isRawPhoto,
  photoLies,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/*
 * Lightroom's Flat-Field Correction: a photo of plain white paper by the
 * same lens, measured once as it was opened, and the photos it evens, each
 * by its own way of lying.
 */

/** The long side the paper is measured at: dust and noise are averaged in its tiles. */
const SIDE = 720;

export type NoPaper =
  | FlatProblem
  /** The two aren't of one camera's shape: cropped, or another camera. */
  | 'another-shape'
  | 'gone';

/** Why a photo of paper evens nothing, in words. */
export const noPaperText = (problem: NoPaper) =>
  problem === 'too-bright'
    ? translate(
        'Part of that photo is as white as it gets, so how bright it was there isn’t known. Take it a stop darker.',
      )
    : problem === 'too-dark'
      ? translate('That photo is too dark to tell. Take it brighter.')
      : problem === 'not-plain'
        ? translate(
            'There is something in that photo. Take one of plain white paper, evenly lit and out of focus.',
          )
        : problem === 'another-shape'
          ? translate(
              'That photo has another shape, so it isn’t the same camera’s whole picture.',
            )
          : translate('That photo isn’t open any more.');

/** A photo of white paper, measured; by its file, so a second photo it evens asks nothing of it. */
const measured = new WeakMap<Blob, Promise<FlatField | FlatProblem>>();

/** How uneven an open photo of white paper came out, or why it can't be told. */
export function paperField(
  paperId: string,
): Promise<FlatField | FlatProblem | 'gone'> {
  const paper = usePhotoStore.getState().photos[paperId];
  if (!paper) return Promise.resolve('gone');
  const { blob } = paper.source;
  let found = measured.get(blob);
  if (!found) {
    found = measure(paperId, paper.name);
    measured.set(blob, found);
    found.catch(() => measured.delete(blob));
  }
  return found;
}

async function measure(
  paperId: string,
  name: string,
): Promise<FlatField | FlatProblem> {
  const ports = photoPorts(paperId);
  const linear = (await ports.cameraData?.()) ?? null;
  const [picture, lies] = await Promise.all([
    ports.measure(paperDocument(linear), SIDE),
    photoLies(paperId),
  ]);
  return measureFlatField(picture, name, lies, linear ? PAPER_WHITE_RAW : 1);
}

/** How much one shape may be off another: a pixel or two a camera leaves out. */
const SHAPE = 0.02;

/** What evens a photo by an open photo of white paper, turned the way the photo lies. */
export async function fieldFor(
  photoId: string,
  paperId: string,
): Promise<FlatField | NoPaper> {
  const field = await paperField(paperId);
  if (typeof field === 'string') return field;
  const { photos } = usePhotoStore.getState();
  const [photo, paper] = [photos[photoId], photos[paperId]];
  if (!photo || !paper) return 'gone';
  const [is, was] = [photo.source, paper.source].map(
    ({ width, height }) => width / height,
  );
  let lies = await photoLies(photoId);
  const alike = (a: number, b: number) => Math.abs(a / b - 1) < SHAPE;
  const aside = lies > 4 !== field.lies > 4;
  if (!alike(is, aside ? 1 / was : was)) {
    if (!alike(is, aside ? was : 1 / was)) return 'another-shape';
    // Upright, and the file doesn't say which way: a lens darkens both alike.
    lies = field.lies > 4 ? 1 : 6;
  }
  return turnedField(field, lies);
}

/**
 * Evens photos by an open photo of white paper, each its own undo (`null`:
 * they are evened no more). What came of each: null when it was evened, or
 * why not.
 */
export async function applyWhitePaper(
  photoIds: readonly string[],
  paperId: string | null,
  amounts: FlatAmounts = {},
): Promise<Map<string, NoPaper | null>> {
  const results = new Map<string, NoPaper | null>();
  const { edit } = usePhotoStore.getState();
  for (const id of photoIds) {
    const field = paperId ? await fieldFor(id, paperId) : null;
    if (typeof field === 'string') {
      results.set(id, field);
      continue;
    }
    const how = { raw: isRawPhoto(id) };
    edit(id, (photo, others) =>
      foundBy(
        setFlatField(photo, field, amounts, { ...how, others }),
        field && { find: 'flat', field, ...amounts },
      ),
    );
    results.set(id, null);
  }
  const failed = [...results.values()].find((each) => each !== null);
  if (failed) {
    toast.add({
      type: 'error',
      title: translate('Not evened'),
      description: noPaperText(failed),
    });
  }
  return results;
}
