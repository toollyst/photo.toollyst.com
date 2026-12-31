import { partInFront, propsOf, type ShapeParts } from '@photo/doc';
import {
  buildWith,
  knifeShapes,
  msg,
  type Photo,
  shapeToolsHere,
  usePhotoStore,
  usePicked,
} from '@photo/editor';
import type { Size } from '@photo/engine';
import { say } from '../../../shared/lib/say';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { type Ink, leaveInk } from '../../../shared/model/tools/ink';

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

const share = (points: readonly XY[], { width, height }: Size) =>
  points.map(({ x, y }) => ({ x: x / width, y: y / height }));

/** Says so when what works shapes out can't be loaded, which is why nothing happens. */
async function toolsMissing() {
  if (await shapeToolsHere()) return false;
  say(
    msg('Could not change the shape'),
    msg('The shape tools did not load. Check the connection and try again.'),
  );
  return true;
}

/** The parts a hand went over put together (`join`) or taken away; what it did stands there until the photo is drawn so. */
export async function build(
  photoId: string,
  { of: parts, hits }: { of: ShapeParts; hits: { ds: readonly string[] } },
  found: readonly number[],
  join: boolean,
) {
  // One alone is one already.
  if (!found.length || (join && found.length < 2)) return;
  const d = found.map((hit) => hits.ds[hit]).join('');
  const shown = parts.regions[found[0]].of.at(-1);
  const step =
    shown === undefined
      ? undefined
      : photoOf(photoId)?.steps.find(({ id }) => id === parts.stepIds[shown]);
  const fill = step && propsOf(step)?.fill;
  const looks: Ink = join
    ? { d, fill: typeof fill === 'string' ? fill : undefined }
    : { d, fill: 'white', takes: true };
  const ink = leaveInk(photoId, looks);
  const picked = usePicked.getState();
  const together = picked.photoId === photoId && picked.ids.length > 1;
  let made: string[] | null = null;
  try {
    made = await buildWith(
      photoId,
      parts,
      join ? { join: [found] } : { take: found },
    );
  } catch {
    await toolsMissing();
  }
  if (!made) return ink.gone();
  ink.made();
  // Picked together, they stay so: the next press is on the same shapes.
  if (together && made.length > 1) usePicked.getState().pick(photoId, made);
}

/** The shapes under a line, each in two along it. */
export async function cut(
  photoId: string,
  line: readonly XY[],
  frame: Size,
  ids: readonly string[] | null,
) {
  if (line.length < 2 || (await toolsMissing())) return;
  const pieces = await knifeShapes(photoId, {
    points: share(line, frame),
    ...(ids ? { ids } : {}),
  });
  if (!pieces) {
    say(
      msg('The line cut nothing'),
      msg('Draw it right across a filled shape.'),
    );
    return;
  }
  if (!ids) return;
  const there = new Set(photoOf(photoId)?.steps.map(({ id }) => id));
  usePicked
    .getState()
    .pick(photoId, [...ids.filter((id) => there.has(id)), ...pieces]);
}

/** The layer a part of is brought in front: the one thing selected. */
export function frontOf(photo: Photo | undefined): string | null {
  const selection = photo?.selection;
  return selection?.kind === 'step'
    ? selection.stepId
    : selection?.kind === 'group'
      ? selection.groupId
      : null;
}

/** What is selected, in front of everything within `around`. */
export function bringInFront(
  photoId: string,
  around: readonly XY[],
  frame: Size,
) {
  const of = frontOf(photoOf(photoId));
  if (!of) {
    say(
      msg('Select a layer first'),
      msg('Then draw round the part of it to show in front.'),
    );
    return;
  }
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = partInFront(now, of, share(around, frame));
    // It stays selected: rings cross twice.
    return edit && { ...edit, selection: now.selection, live: true };
  });
}
