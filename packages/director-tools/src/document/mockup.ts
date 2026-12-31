import type { ToolContext } from '@photo/director-mcp';
import {
  type LayWhere,
  layFlow,
  MOCKUP_STRENGTH,
  type MockupChange,
  makeMockup,
  mockupOf,
  type PhotoDocument,
  setMockup,
  takeOffFace,
} from '@photo/doc';
import { LAID_SIZE } from '@photo/engine';
import { z } from 'zod';

import type { Editing, PhotoView, WindowPorts } from './deps';
import { editHelpers, preparedOr } from './hand-over';

/** `reshape`'s mockup: art laid on something in the photo, and slid over it. */
export const mockupInput = z.object({
  at: z
    .array(z.number().min(0).max(1))
    .length(2)
    .nullish()
    .describe(
      'A place on the thing [x, y]: its flat or round face is found by its outline (the object model); a shirt takes a box there, with folds.',
    ),
  selected: z.boolean().nullish().describe('On what is selected instead.'),
  face: z
    .array(z.number())
    .nullish()
    .describe(
      'Its face told: 4 corners [x, y, …] from top left, clockwise; a round one (cup) also the middle of its front at the top and at the foot (12 numbers).',
    ),
  u: z.number().nullish().describe('Its middle on the face, 0–1 across.'),
  v: z.number().nullish().describe('0–1 down.'),
  size: z
    .number()
    .min(LAID_SIZE.least)
    .max(LAID_SIZE.most)
    .nullish()
    .describe('Its width, of the face’s.'),
  turn: z.number().nullish().describe('Turned, degrees.'),
  strength: z
    .number()
    .min(0)
    .max(100)
    .nullish()
    .describe('How far folds move it; null: 10 on corners and cloth, else 0.'),
  blend: z
    .enum(['multiply', 'screen'])
    .nullish()
    .describe('screen on dark things; null: by how light it is there.'),
  off: z.boolean().nullish().describe('true takes it off its face again.'),
});

const NONE =
  'No mockup: it takes layers or things (not locked) that draw something, and a face whose corners bulge out on every side.';

export async function layMockup(
  deps: Editing & WindowPorts,
  context: ToolContext,
  photo: Pick<PhotoView, 'id' | 'document' | 'frame'>,
  ids: string[],
  corners: number[] | null,
  {
    at,
    selected,
    face,
    strength,
    blend,
    off,
    ...given
  }: z.infer<typeof mockupInput>,
) {
  const { edit } = editHelpers(deps);
  const said = Object.fromEntries(
    Object.entries({ ...given, strength, blend }).filter(
      ([, value]) => value !== null && value !== undefined,
    ),
  ) as MockupChange;
  const where: LayWhere | null = at
    ? { at: { x: at[0], y: at[1] } }
    : face
      ? { face }
      : selected
        ? { selected: true }
        : null;
  const done = (_: PhotoDocument, made: { result: string }) => ({
    layerId: made.result,
  });
  const or = <T>(made: T | null): T => {
    if (!made) throw new Error(NONE);
    return made;
  };
  const { frame } = photo;
  if (where) {
    const { strength: folds, blend: mixed, ...on } = said;
    const ports = deps.ports(context, photo.id);
    const flow = preparedOr(
      await layFlow(photo.document, ids, where, ports, {
        at: on,
        strength: folds,
        blend: mixed,
      }),
      ({ problem }) =>
        problem === 'empty'
          ? 'Nothing with a face was found there: press the thing in its middle, or give `face`.'
          : NONE,
    );
    return edit(
      context,
      photo.id,
      (now, others) => or(flow.make(now, others)),
      done,
    );
  }
  if (corners && ids.length === 1) {
    return edit(
      context,
      photo.id,
      (now) =>
        or(
          makeMockup(now, ids[0], corners, frame, strength ?? MOCKUP_STRENGTH),
        ),
      done,
    );
  }
  if (ids.length !== 1 || !mockupOf(photo.document, ids[0])) {
    throw new Error(
      'A mockup takes ids and where: `at` (a place on the thing), `selected`, `face`, or `corners`. Of one there is, its layerId and what changes.',
    );
  }
  if (off) {
    return edit(context, photo.id, (now) => or(takeOffFace(now, ids[0])));
  }
  return edit(
    context,
    photo.id,
    (now) => or(setMockup(now, ids[0], said, frame)),
    done,
  );
}
