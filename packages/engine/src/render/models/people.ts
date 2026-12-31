import type { RenderContext } from '../../layers/define';
import {
  PEOPLE_SIDE,
  type People,
  type PeopleFound,
  splitPeople,
} from '../../selection/people';
import { answerKey } from './model-answers';
import { findPeopleAt } from './onnx';

/*
 * Worker only. Select People: the people model and the face model, run in
 * the model worker on a copy of the picture at most PEOPLE_SIDE across (so
 * a preview and the full size, and the window's get_scene, find the same
 * people), once per picture, and the people told apart.
 */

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
    throw new Error(
      'Couldn’t load the people model. Check your connection and try again.',
    );
  });
  return { found, people: splitPeople(found) };
}

const seen = new WeakMap<object, Promise<PeopleSeen>>();

/** The people in a picture, remembered for this input. */
export function cachedPeople(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<PeopleSeen> {
  const key = answerKey(input);
  let pending = seen.get(key);
  if (!pending) {
    pending = peopleIn(input, status);
    seen.set(key, pending);
    pending.catch(() => seen.delete(key));
  }
  return pending;
}
