import {
  type AreaMask,
  type AreaUse,
  areaAsMade,
  cropToSelectionFlow,
  type EraseBy,
  eraseSelectedFlow,
  type FillBy,
  type Flow,
  fillAroundFlow,
  foundMaskFor,
  type LutPlace,
  layHereFlow,
  maskAssets,
  placeOfUse,
  removeBackgroundFlow,
  type Step,
  USUAL_MARGIN,
  type UseOn,
} from '@photo/doc';
import { type Area, type FormValues, sameData } from '@photo/engine';

import {
  commitFlow,
  forgetAssets,
  type Photo,
  photoAssets,
  photoPorts,
  stepIsOf,
  usePhotoStore,
} from '../../../entities/photo';
import { msg } from '../../../shared/i18n';
import { modelsHere } from '../../../shared/models';
import { making, sayNotDone } from '../lib/making';
import { selectionKept } from './coming';
import { withThing } from './find';
import { itemsOf } from './things';
import { type AimedAt, areaUsesOf } from './uses';

/*
 * What a hand does with a selection: each on what `areaUses` says as it is
 * pressed, one undo, the selection as it was after. Nothing waits for the
 * picture of the one before: a selection whose shapes say where it is goes
 * in at once, and one that looks at the picture says what it is doing.
 */

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

const NOTHING = msg('Nothing changed');

/** Why a use can't be done where it would go. */
const HELD: Record<NonNullable<UseOn['held']>, string> = {
  locked: msg('The layer it is on is locked. Unlock it first.'),
  hidden: msg('The layer it is on is hidden. Show it first.'),
  blank: msg('There is no photo here. Select a layer first.'),
  unmaskable: msg('A part of this layer can’t be hidden.'),
};

/** Whether it can't be done there, which is said. */
function isHeld({ held }: UseOn): boolean {
  if (held) sayNotDone({ title: NOTHING, description: HELD[held] });
  return !!held;
}

type Doing = {
  photo: Photo;
  use: UseOn;
  ports: ReturnType<typeof photoPorts>;
};

/**
 * Does one thing with what is selected: what it is on is worked out, then
 * the edit, on the photo as it is by then. What it was on; null when
 * nothing was done, which is said. `flow` gives null when it goes on
 * another way.
 */
async function doing<R>(
  photoId: string,
  what: AreaUse,
  at: AimedAt,
  working: string,
  flow: (doing: Doing) => Promise<Flow<R> | null>,
  made?: (result: R) => void,
): Promise<UseOn | null> {
  await selectionKept(photoId);
  const photo = photoOf(photoId);
  if (!photo?.area) return null;
  let on: UseOn | null = null;
  const done = await making(working, async () => {
    const use = (await areaUsesOf(photo, at))[what];
    if (isHeld(use)) return null;
    const ports = photoPorts(photoId);
    const next = await flow({ photo, use, ports });
    if (!next) return null;
    const outcome = commitFlow(photoId, next);
    if (outcome.done) {
      on = use;
      made?.(outcome.result);
    }
    return { outcome };
  });
  return done ? on : null;
}

/** Something erased, until the first picture without it is there: asked for again meanwhile, it is one. */
type Going = {
  photoId: string;
  /** The selection as it was made, what it is aimed at, and what fills it. */
  area: Area;
  aim: string;
  /** What it is in the document; null while it is worked out. */
  step: Step | null;
};

let going: readonly Going[] = [];

/** Whether its picture is still to come: it is in the document as it went in, and no picture with it was drawn yet. */
function isGoing({ photoId, step }: Going): boolean {
  if (!step) return true;
  const { photos, computing } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo || !computing[photoId]) return false;
  const at = photo.steps.findIndex(({ id }) => id === step.id);
  return (
    at >= 0 &&
    sameData(photo.steps[at].values, step.values) &&
    !photo.steps.slice(at).some(({ id }) => stepIsOf(photoId, photo, id))
  );
}

/** Whether what fills isn't on this device yet: it is asked for, and `again` goes on once it is there. */
async function waitsForModel(
  photoId: string,
  fill: FillBy,
  again: () => void,
): Promise<boolean> {
  if (fill !== 'model' || (await modelsHere(itemsOf('erase')))) return false;
  void withThing(photoId, 'erase', again);
  return true;
}

const ERASING = msg('Erasing what is selected…');

export type Erased = 'filled' | 'hidden';

/**
 * Erases what is selected (the Erase button, Delete): filled from round it
 * on the photo, `fill` saying by what, hidden by its mask on a layer. The
 * model is asked for first where it isn't on this device. What was done;
 * null when nothing was, or it waits for the model.
 */
export async function eraseSelected(
  photoId: string,
  at: AimedAt,
  fill: EraseBy,
): Promise<Erased | null> {
  const photo = photoOf(photoId);
  if (!photo?.area) return null;
  going = going.filter(isGoing);
  const asked: Going = {
    photoId,
    area: areaAsMade(photo.area),
    aim: JSON.stringify([at.aim, photo.selection, fill]),
    step: null,
  };
  const again = going.some(
    (one) =>
      one.photoId === photoId &&
      one.aim === asked.aim &&
      sameData(one.area, asked.area),
  );
  if (again) {
    sayNotDone({ title: msg('It is being erased already') });
    return null;
  }
  going = [...going, asked];
  const on = await doing(
    photoId,
    'erase',
    at,
    ERASING,
    async ({ use, ports }) =>
      !use.maskId &&
      (await waitsForModel(photoId, fill, () => {
        void eraseSelected(photoId, at, fill);
      }))
        ? null
        : eraseSelectedFlow(photo, { fill, margin: USUAL_MARGIN, use }, ports),
    (stepId) => {
      asked.step =
        photoOf(photoId)?.steps.find(({ id }) => id === stepId) ?? null;
    },
  );
  if (!on) going = going.filter((one) => one !== asked);
  return on && (on.maskId ? 'hidden' : 'filled');
}

/** Fills what is selected from round it, `margin` past it, on a layer that is selected after: its values are what comes next. */
export const fillFromAround = async (
  photoId: string,
  at: AimedAt,
  { fill, margin, photos }: { fill: FillBy; margin: number; photos?: string[] },
): Promise<boolean> =>
  !!(await doing(
    photoId,
    'fill',
    at,
    msg('Filling what is selected…'),
    async ({ photo, use, ports }) =>
      (await waitsForModel(photoId, fill, () => {
        void fillFromAround(photoId, at, { fill, margin, photos });
      }))
        ? null
        : fillAroundFlow(
            photo,
            { fill, margin, photos, use, pick: true },
            ports,
          ),
  ));

/** Keeps only what is selected, of the photo (its cutout) or of a layer (its mask). */
export const removeBackground = async (
  photoId: string,
  at: AimedAt,
): Promise<boolean> =>
  !!(await doing(
    photoId,
    'background',
    at,
    msg('Removing the background…'),
    ({ photo, use, ports }) => removeBackgroundFlow(photo, use, ports),
  ));

/** Lays a layer that changes only what is selected (an adjustment, an effect, a color), and selects it. */
export const layOnSelected = async (
  photoId: string,
  at: AimedAt,
  {
    toolId,
    values,
    label,
  }: { toolId: string; values?: FormValues; label?: string },
): Promise<boolean> =>
  !!(await doing(
    photoId,
    'adjust',
    at,
    msg('Making the layer…'),
    ({ photo, use, ports }) =>
      layHereFlow(photo, { toolId, values, use, label }, ports),
  ));

/** Where a LUT that recolors only what is selected goes, once one is picked. */
export type PlaceHere = {
  placeOf: (photo: Photo) => LutPlace | null;
  /** None was: what was drawn for it goes. */
  letGo: () => void;
};

/**
 * The place of a layer that will change only what is selected, picked
 * after: its mask is ready by then, and it goes where `areaUses` says now.
 */
export async function placeOnSelected(
  photoId: string,
  at: AimedAt,
): Promise<PlaceHere | null> {
  const photo = photoOf(photoId);
  if (!photo?.area) return null;
  let place: PlaceHere | null = null;
  await making(msg('Making the mask…'), async () => {
    const use = (await areaUsesOf(photo, at)).adjust;
    if (isHeld(use)) return null;
    const mask: AreaMask | null = await foundMaskFor(
      photo,
      photoPorts(photoId),
    );
    if (!mask)
      return { outcome: { done: false, problem: { problem: 'empty' } } };
    const indexOf = placeOfUse(photo, use);
    place = {
      placeOf: (now) => {
        const index = indexOf(now);
        return index === null ? null : { index, laid: true, mask };
      },
      letGo: () => {
        const used = photoAssets(usePhotoStore.getState(), photoId);
        forgetAssets(maskAssets(mask).filter((id) => !used.has(id)));
      },
    };
    return null;
  });
  return place;
}

/** Cuts the canvas to the box round what is selected. */
export async function cropSelected(photoId: string): Promise<boolean> {
  const photo = photoOf(photoId);
  if (!photo?.area) return false;
  return making(
    msg('Cropping…'),
    async () => ({
      outcome: commitFlow(
        photoId,
        await cropToSelectionFlow(photo, photoPorts(photoId)),
      ),
    }),
    {
      nothing: {
        title: NOTHING,
        description: msg('All of the picture is selected already.'),
      },
    },
  );
}
