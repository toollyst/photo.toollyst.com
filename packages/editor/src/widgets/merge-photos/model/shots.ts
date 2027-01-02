import {
  type FileMetadata,
  type MergeKind,
  type MergeSettings,
  mergeStep,
  NO_INFO,
  type PhotoInfo,
  referenceOf,
  sortItems,
  stopsOf,
  takenOf,
} from '@photo/doc';
import {
  type HowFar,
  renderEngine,
  type ShotsKind,
  type ShotsRead,
  type Size,
} from '@photo/engine';

import {
  type HeldMerge,
  holdFinished,
  holdMerged,
} from '../../../entities/photo';
import { finishedPhoto } from '../../../features/open-photo';
import { printPhoto } from '../../../features/print-photos';

/*
 * Shots read to be merged, open or not: each finished as its layers leave
 * it and held in the engine, small for a screen or whole on the disk's
 * scratch, one after another; and the merge of them, whichever kind.
 */

/** A photo to merge, as known without reading its pixels. */
export type Shot = {
  id: string;
  name: string;
  size: Size;
  info: PhotoInfo;
  file: FileMetadata | null;
};

/** A photo that isn't in the merge, and why, when that is known. */
export type NotMerged = { id: string; name: string; why?: string };

const whyOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The photos in the order they were taken, or by name where one doesn't say when; those that aren't there apart. */
export async function shotsOf(
  ids: readonly string[],
  nameOf: (id: string) => string,
): Promise<{ shots: Shot[]; unread: NotMerged[] }> {
  const shots: Shot[] = [];
  const unread: NotMerged[] = [];
  for (const id of new Set(ids)) {
    try {
      const { size, facts } = await printPhoto(id);
      const { info = NO_INFO, file = null } = facts;
      shots.push({ id, name: nameOf(id) || facts.name, size, info, file });
    } catch (error) {
      unread.push({ id, name: nameOf(id), why: whyOf(error) });
    }
  }
  const isTold = shots.every(({ info, file }) => takenOf(info, file) !== null);
  const items = shots.map((shot) => ({
    ...shot,
    createdAt: 0,
    updatedAt: 0,
    edited: false,
  }));
  const order = { by: isTold ? ('taken' as const) : ('name' as const) };
  return {
    shots: sortItems(items, { ...order, down: false }).map(
      ({ createdAt: _, updatedAt: __, edited: ___, ...shot }) => shot,
    ),
    unread,
  };
}

/** A shot held in the engine under `key`, `held` large there. */
export type HeldShot = Shot & { key: string; held: Size; letGo: () => void };

/** How much of the screen's shots is held at once, in pixels: many are held smaller. */
const SCREEN_PIXELS = 1e8;
const SCREEN_SIDE = 1400;

/** The long side each of `count` shots is held at for a screen. */
export const screenSide = (count: number) =>
  Math.round(Math.min(SCREEN_SIDE, Math.sqrt(SCREEN_PIXELS / count)));

/**
 * Reads the shots, one at a time: for a screen when `side` says how large,
 * else whole. Those that can't be read are told and left out. Stopped, it
 * throws and holds none.
 */
export async function holdShots(
  shots: readonly Shot[],
  {
    side,
    signal,
    onDone,
  }: { side?: number; signal?: AbortSignal; onDone?: (done: number) => void },
): Promise<{ held: HeldShot[]; unread: NotMerged[] }> {
  const held: HeldShot[] = [];
  const unread: NotMerged[] = [];
  try {
    for (const [index, shot] of shots.entries()) {
      signal?.throwIfAborted();
      const { size } = shot;
      const scale = side
        ? Math.min(1, side / Math.max(size.width, size.height))
        : 1;
      try {
        const { finished, close } = await finishedPhoto(shot.id);
        try {
          const made = await holdFinished(
            finished,
            side
              ? {
                  as: {
                    width: Math.max(1, Math.round(size.width * scale)),
                    height: Math.max(1, Math.round(size.height * scale)),
                  },
                  quick: true,
                }
              : { rest: true },
          );
          const { key, letGo } = made;
          held.push({ ...shot, key, held: made.size, letGo });
        } finally {
          close();
        }
      } catch (error) {
        unread.push({ id: shot.id, name: shot.name, why: whyOf(error) });
      }
      onDone?.(index + 1);
    }
    signal?.throwIfAborted();
    return { held, unread };
  } catch (error) {
    for (const { letGo } of held) letGo();
    throw error;
  }
}

/** What held shots were taken for, and by their ids how light each is and which are brackets of places beside each other. */
export type Judged = {
  kind: ShotsKind;
  light: ReadonlyMap<string, number>;
  brackets: readonly (readonly string[])[] | null;
};

/** Of shots nobody looked at. */
export const NOT_JUDGED: Judged = {
  kind: 'stack',
  light: new Map(),
  brackets: null,
};

export async function judge(held: readonly HeldShot[]): Promise<Judged> {
  const { kind, light, brackets }: ShotsRead = await renderEngine.readShots(
    held.map(({ key }) => key),
    held.map(({ file }) => stopsOf(file)),
  );
  return {
    kind,
    light: new Map(held.map(({ id }, k) => [id, light[k]])),
    brackets:
      brackets?.map((bracket) => bracket.map((at) => held[at].id)) ?? null,
  };
}

/** What is asked of a merge. */
export type MergeAsk = {
  kind: MergeKind;
  settings: MergeSettings;
  /** The shot the others are lined up on; the one its kind says when null, or when it isn't there. */
  reference: string | null;
  showGhosts?: boolean;
};

/** Shapes this much apart are not shots laid one over the other. */
const SHAPE = 0.02;

/** The shot the others are lined up on. */
export function referenceIn<Of extends { id: string }>(
  shots: readonly Of[],
  light: ReadonlyMap<string, number>,
  { kind, reference }: Pick<MergeAsk, 'kind' | 'reference'>,
): Of {
  return (
    shots.find(({ id }) => id === reference) ??
    shots[
      referenceOf(
        kind,
        shots.map(({ id }) => light.get(id) ?? 0),
      )
    ]
  );
}

export type MergeOf = Pick<HeldMerge, 'key' | 'size' | 'letGo'> & {
  reference: HeldShot;
  leftOut: NotMerged[];
};

/** One place's bracket merged: a shot like the others, and what of it isn't in it. */
export type MergedBracket = { shot: HeldShot; leftOut: NotMerged[] };

export type MergeHeldHow = {
  signal?: AbortSignal;
  onFar?: (how: HowFar) => void;
  /** Brackets merged before, by what they are of and how: the same are not merged again. Whoever has it lets go of them. */
  kept?: Map<string, MergedBracket>;
};

/** Merges held shots as asked; what comes of it is the caller's to let go of. Throws, saying why, when they can't be. */
export async function mergeHeld(
  held: readonly HeldShot[],
  judged: Judged,
  ask: MergeAsk,
  how: MergeHeldHow = {},
): Promise<MergeOf> {
  if (held.length < 2) throw new Error('Pick two photos or more to merge.');
  if (ask.kind === 'hdr-panorama') {
    return mergeBrackets(held, judged, ask, how);
  }
  const { light } = judged;
  const reference = referenceIn(held, light, ask);
  const shape = ({ size }: Shot) => size.width / size.height;
  // Laid one over the other, a shot of another shape would be stretched.
  const isOther = (shot: HeldShot) =>
    ask.kind !== 'panorama' &&
    Math.abs(shape(shot) / shape(reference) - 1) > SHAPE;
  const others = held.filter((shot) => shot !== reference && !isOther(shot));
  if (!others.length) {
    throw new Error(
      'These photos aren’t the same shape, so none lies on another.',
    );
  }
  const { key, size, leftOut, letGo } = await holdMerged(
    reference.key,
    mergeStep(
      ask.kind,
      ask.settings,
      others.map((shot) => shot.key),
      ask.showGhosts,
    ),
    how,
  );
  const lost = new Set(leftOut);
  return {
    key,
    size,
    letGo,
    reference,
    leftOut: held.flatMap((shot) => {
      const { id, name } = shot;
      if (isOther(shot)) return [{ id, name, why: 'It has another shape.' }];
      return lost.has(shot.key)
        ? [{ id, name, why: 'It shows nothing the others do.' }]
        : [];
    }),
  };
}

/** An HDR panorama: each place's bracket merged first, on its middle exposure, then those joined as any panorama is. */
async function mergeBrackets(
  held: readonly HeldShot[],
  judged: Judged,
  ask: MergeAsk,
  { signal, onFar, kept }: MergeHeldHow,
): Promise<MergeOf> {
  const places = (judged.brackets ?? [])
    .map((ids) => held.filter(({ id }) => ids.includes(id)))
    .filter((shots) => shots.length);
  if (places.length < 2) {
    throw new Error(
      'These aren’t brackets of places beside each other. Merge them as HDR, or as a panorama.',
    );
  }
  const isShown = ask.showGhosts ?? false;
  const made = kept ?? new Map<string, MergedBracket>();
  const leftOut: NotMerged[] = [];
  /** How far this step of them all is. */
  const farOf =
    (step: number) =>
    ({ message, done = 0, total }: HowFar) =>
      onFar?.(
        total
          ? {
              message,
              done: step * total + done,
              total: total * (places.length + 1),
            }
          : { message },
      );
  try {
    const shots: HeldShot[] = [];
    const inPlace = new Map<string, readonly HeldShot[]>();
    for (const [index, place] of places.entries()) {
      if (place.length === 1) {
        shots.push(place[0]);
        inPlace.set(place[0].id, place);
        continue;
      }
      const { ghosts, align } = ask.settings;
      const key = JSON.stringify([
        place.map((shot) => shot.key),
        ghosts,
        align,
        isShown,
      ]);
      let one = made.get(key);
      if (!one) {
        const merge = await mergeHeld(
          place,
          judged,
          { ...ask, kind: 'hdr', reference: null },
          { signal, onFar: farOf(index) },
        );
        const { key: merged, size, letGo } = merge;
        one = {
          shot: { ...merge.reference, key: merged, held: size, letGo },
          leftOut: merge.leftOut,
        };
        made.set(key, one);
      }
      leftOut.push(...one.leftOut);
      shots.push(one.shot);
      inPlace.set(one.shot.id, place);
    }
    const joined = await mergeHeld(
      shots,
      judged,
      { ...ask, kind: 'panorama', reference: null, showGhosts: false },
      { signal, onFar: farOf(places.length) },
    );
    return {
      ...joined,
      leftOut: [
        ...leftOut,
        ...joined.leftOut.flatMap(({ id, why }) =>
          (inPlace.get(id) ?? []).map((shot) => ({
            id: shot.id,
            name: shot.name,
            why,
          })),
        ),
      ],
    };
  } finally {
    if (!kept) for (const { shot } of made.values()) shot.letGo();
  }
}
