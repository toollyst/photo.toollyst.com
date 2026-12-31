import type { RenderContext } from '../../layers/define';
import {
  PEOPLE_SIDE,
  type People,
  type PeopleFound,
  splitPeople,
} from '../../selection/people';
import { type Asker, answered } from './answering';
import { rememberedOf } from './model-answers';
import { pixelsHash, planesKept } from './model-pictures';
import { findPeopleAt } from './onnx';

/*
 * Worker only. Select People: the people model and the face model, run in
 * the model worker on a copy of the picture at most PEOPLE_SIDE across (so
 * a preview and the full size, and the window's get_scene, find the same
 * people), once per picture, and the people told apart.
 */

const MISSING_MODEL =
  'Couldn’t load the people model. Check your connection and try again.';

export type PeopleSeen = { found: PeopleFound; people: People };

async function peopleIn(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<PeopleSeen> {
  status('Finding people…');
  const scale = Math.min(1, PEOPLE_SIDE / Math.max(input.width, input.height));
  const copy = await createImageBitmap(input, {
    resizeWidth: Math.max(1, Math.round(input.width * scale)),
    resizeHeight: Math.max(1, Math.round(input.height * scale)),
    resizeQuality: 'high',
  });
  const found = await findPeopleAt(copy).catch(() => {
    throw new Error(MISSING_MODEL);
  });
  return seenIn(found);
}

const seenIn = (found: PeopleFound): PeopleSeen => ({
  found,
  people: splitPeople(found),
});

const seen = rememberedOf<PeopleSeen>('people');

/** How the people found are kept: as the models gave them, told apart again as they are read. */
const PEOPLE = planesKept<PeopleSeen>({
  to: ({ found: { classes, ...about } }) => ({ about, planes: { classes } }),
  from({ about, planes: { classes } }) {
    const { width, height, faces } = about as PeopleFound;
    const isTheirs =
      classes instanceof Float32Array &&
      classes.length > 0 &&
      classes.length % (width * height) === 0 &&
      Array.isArray(faces);
    if (!isTheirs) throw new Error('not of people');
    return seenIn({ width, height, classes, faces });
  },
});

/** The people in a picture, remembered for this input, and kept with the photo of the step that asks. */
export function cachedPeople(
  input: ImageBitmap,
  status: RenderContext['status'],
  asker?: Asker,
): Promise<PeopleSeen> {
  const find = () => seen.of(input, '', () => peopleIn(input, status));
  if (!asker) return find();
  return answered(
    {
      kind: 'people',
      item: 'people',
      on: input,
      hash: () => pixelsHash(input),
      missing: MISSING_MODEL,
    },
    asker,
    PEOPLE,
    find,
  );
}
