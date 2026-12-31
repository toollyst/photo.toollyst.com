import {
  type AnswerJob,
  type AreaAnswer,
  type DepthMap,
  horizonOf,
  type Rect,
  type Size,
} from '@photo/engine';

import { withLayout } from '../canvas/guides';
import type { DocumentLayout, PhotoDocument, Step } from '../document';
import { type Edit, settle } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, FlowProblem, PhotoPorts, Prepared } from '../flows';
import { jobOf } from '../jobs';
import { drawnJob } from '../layers/fit-background';
import { transformSteps } from '../layers/transform';
import { groupChain, groupSpan, groupSteps } from '../read';

/*
 * How large a picture stands in the photo behind it: on a level ground, a
 * thing as tall as the camera is high reaches the horizon wherever it
 * stands, so how far its foot is under the horizon tells how large anything
 * is there (Criminisi and others, Single View Metrology, 2000). The ground
 * is the photo's own, found once or put by hand; a layer is made as tall as
 * it is asked to be where it stands, only when it is asked.
 */

/** Where the ground of the picture ends, down from its top in its pixels, and how high over it the camera was, in meters. */
export type Ground = NonNullable<DocumentLayout['ground']>;

/** What a camera is held at, and how tall a person is, when nothing says: meters. */
export const EYE_LEVEL = 1.6;
export const PERSON = 1.7;
/** The heights a camera and a thing may be said to have, in meters. */
export const CAMERA_RANGE = [0.05, 5000] as const;
export const TALL_RANGE = [0.01, 1000] as const;
/** Where the horizon starts when none is found, of the picture's height. */
const MIDDLE = 0.45;
/** The least a foot is under the horizon to tell a size by, of the picture's height. */
const UNDER = 0.01;

const within = (value: number, [least, most]: readonly [number, number]) =>
  Math.min(most, Math.max(least, value));

export const groundOf = (photo: Pick<PhotoDocument, 'layout'>): Ground | null =>
  photo.layout?.ground ?? null;

/** Puts the horizon or the camera's height where a hand says; one drag, one undo. */
export function setGround(
  photo: PhotoDocument,
  change: Partial<Ground>,
  size: Size,
): Edit | null {
  const was = groundOf(photo) ?? {
    horizon: size.height * MIDDLE,
    camera: EYE_LEVEL,
  };
  const { horizon, camera } = { ...was, ...change };
  if (!Number.isFinite(horizon) || !Number.isFinite(camera)) return null;
  return withLayout(
    photo,
    'Horizon line',
    {
      ...photo.layout,
      ground: {
        horizon: Math.round(horizon * 100) / 100,
        camera: within(camera, CAMERA_RANGE),
      },
    },
    undefined,
    'camera' in change ? 'ground:camera' : 'ground:horizon',
  );
}

/** How tall (meters) what fills a box (0–1 of the picture) is, standing where its foot is; null with its foot not under the horizon. */
export function metersOf(ground: Ground, box: Rect, size: Size): number | null {
  const under = (box.y + box.height) * size.height - ground.horizon;
  if (under < size.height * UNDER) return null;
  return (ground.camera * box.height * size.height) / under;
}

/**
 * Makes a layer as tall as it is said to be, its foot where it is: `box` is
 * round all that is drawn on it. Null when it is so already, is locked, or
 * stands on no ground.
 */
export function sizeTo(
  photo: PhotoDocument,
  layerId: string,
  box: Rect,
  meters: number,
  size: Size,
): Edit | null {
  const ground = groundOf(photo);
  const now = ground && metersOf(ground, box, size);
  if (!now || !(meters > 0)) return null;
  const by = within(meters, TALL_RANGE) / now;
  if (Math.abs(by - 1) < 1e-4) return null;
  const width = box.width * by;
  const height = box.height * by;
  const edit = transformSteps(photo, [layerId], {
    from: box,
    to: {
      x: box.x + (box.width - width) / 2,
      y: box.y + box.height - height,
      width,
      height,
    },
    size,
  });
  return edit && { ...edit, label: 'Real size', key: undefined, live: false };
}

/** The steps behind a layer: those of the picture it is put on. */
function behind(photo: PhotoDocument, layerId: string): Step[] {
  const outer = groupChain(photo.groups, layerId).at(-1) ?? layerId;
  const span = groupSpan(photo, outer);
  return span ? photo.steps.slice(0, span.start) : [];
}

/** How far things are behind a layer, asked. */
const groundJob = (photo: PhotoDocument, layerId: string): AnswerJob => ({
  ask: { kind: 'depth', scene: true },
  look: { under: behind(photo, layerId).map((step) => jobOf(photo, step)) },
  shown: [],
});

const mapOf = (answer: AreaAnswer): DepthMap => {
  if (answer.kind !== 'depth') throw new Error('No depth was answered.');
  return answer.map;
};

/** Points of a body (`bodies`): both of a pair. */
const EYES = [2, 5];
const HIPS = [23, 24];
const HEELS = [29, 30];
/** How far up a person their eyes are, of how tall they are. */
const EYES_AT = 0.936;
/** The least a person is seen tall, of the picture's height, to tell by. */
const SEEN = 0.04;

/**
 * How high the camera was, by the people who stand in the picture (0–1
 * points): each one's own height is as good as any for how high the
 * horizon crosses them. Null when nobody stands there whole.
 */
export function cameraBy(
  bodies: readonly (readonly number[])[],
  horizon: number,
  { width, height }: Size,
): number | null {
  const found: number[] = [];
  for (const body of bodies) {
    const mid = (pair: number[], k: 0 | 1) =>
      (body[pair[0] * 2 + k] + body[pair[1] * 2 + k]) / 2;
    const [eyes, hips, heels] = [EYES, HIPS, HEELS].map((pair) => ({
      x: mid(pair, 0) * width,
      y: mid(pair, 1) * height,
    }));
    if (heels.y > height || eyes.y < 0) continue;
    const tall = (heels.y - eyes.y) / EYES_AT;
    if (tall < SEEN * height) continue;
    // Upright, on straight legs: not sat, bent or lying.
    if (Math.abs(heels.x - eyes.x) > tall * 0.25) continue;
    if ((heels.y - hips.y) / tall < 0.42) continue;
    const under = heels.y - horizon;
    if (under < height * UNDER) continue;
    found.push((under * PERSON) / tall);
  }
  if (!found.length) return null;
  found.sort((a, b) => a - b);
  return within(found[Math.floor(found.length / 2)], CAMERA_RANGE);
}

/** Whether what is behind a layer is the photo itself, no other picture laid on it. */
const isPhoto = (steps: readonly Step[]) =>
  steps.every(({ groupId }) => !groupId);

/** The ports the ground is found by. `bodies`: none when their model is not to be asked. */
type GroundPorts = Pick<PhotoPorts, 'answer' | 'bodies' | 'frame'>;

/** Whether the horizon was found, and whether anybody stood there to tell the camera's height by. */
export type GroundFound = { found: boolean; people: boolean };

/** The ground behind a layer: put at the middle when none is seen, for a hand to move. */
async function lookedFor(
  photo: PhotoDocument,
  layerId: string,
  { answer, bodies, frame }: GroundPorts,
): Promise<GroundFound & { ground: Ground }> {
  const at = horizonOf(mapOf(await answer(groundJob(photo, layerId))));
  const horizon = at === null ? null : at * frame.height;
  const seen =
    horizon !== null && isPhoto(behind(photo, layerId))
      ? cameraBy(await bodies(), horizon, frame)
      : null;
  return {
    ground: {
      horizon: horizon ?? frame.height * MIDDLE,
      camera: seen ?? EYE_LEVEL,
    },
    found: horizon !== null,
    people: seen !== null,
  };
}

const looks = (photo: PhotoDocument, layerId: string) =>
  photo.groups[layerId] ? groundJob(photo, layerId).look : null;

/**
 * Finds the ground behind a layer, in place of what was put: the horizon by
 * how far things are, and how high the camera was by who stands there.
 */
export async function groundFlow(
  photo: PhotoDocument,
  layerId: string,
  ports: GroundPorts,
): Promise<Flow<GroundFound>> {
  if (!photo.groups[layerId]) return { problem: 'nothing' };
  const { ground, ...result } = await lookedFor(photo, layerId, ports);
  return guarded(photo, { also: (now) => looks(now, layerId) }, (now) => {
    const edit = setGround(now, ground, ports.frame);
    // As it was found is worth saying, though it is where it was.
    return {
      ...(edit ?? {
        label: 'Horizon line',
        steps: now.steps,
        selection: now.selection,
      }),
      key: undefined,
      result,
    };
  });
}

/** How a layer stands: its height in meters (null in the air), and by what ground. */
export type Stands = GroundFound & {
  meters: number | null;
  ground: Ground;
};

/**
 * A layer made as tall as it is said to be (`meters`; null: as it is, only
 * told), by the ground the photo has, is said to have, or is found to have.
 * `now` is how it stands before. `empty` when nothing is drawn on it.
 */
export async function realSizeFlow(
  photo: PhotoDocument,
  layerId: string,
  { meters, ...said }: Partial<Ground> & { meters: number | null },
  ports: GroundPorts & Pick<PhotoPorts, 'areaBounds'>,
): Promise<(Prepared<Stands> & { now: Stands }) | FlowProblem> {
  const job = photo.groups[layerId] && drawnJob(photo, layerId);
  if (!job) return { problem: 'nothing' };
  const box = await ports.areaBounds(job);
  if (!box) return { problem: 'empty' };
  const { frame } = ports;
  const had = groundOf(photo);
  const seen =
    had || said.horizon !== undefined
      ? null
      : await lookedFor(photo, layerId, ports);
  const ground = {
    horizon: frame.height * MIDDLE,
    camera: EYE_LEVEL,
    ...(had ?? seen?.ground),
    ...said,
  };
  const stands = (meters: number | null): Stands => ({
    meters,
    ground,
    found: seen?.found ?? true,
    people: seen?.people ?? false,
  });
  const now = metersOf(ground, box, frame);
  const prepared = guarded(
    photo,
    {
      also: (then) => [
        seen ? looks(then, layerId) : groundOf(then),
        groupSteps(then, layerId),
      ],
    },
    (then) => {
      const put = setGround(then, ground, frame);
      const on = put ? settle(then, put) : then;
      const sized =
        meters === null || now === null
          ? null
          : sizeTo(on, layerId, box, meters, frame);
      const edit =
        put && sized ? { ...sized, layout: put.layout } : (sized ?? put);
      return (
        edit && {
          ...edit,
          key: undefined,
          result: stands(sized ? meters : now),
        }
      );
    },
  );
  return { ...prepared, now: stands(now) };
}
