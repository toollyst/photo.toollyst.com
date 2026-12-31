import {
  LUT_TOOL,
  type LutPlace,
  lutPlace,
  ownStep,
  type PhotoDocument,
  putLut,
  runsModel,
  type Step,
  selectedThing,
  takeLutOff,
} from '@photo/doc';
import {
  findLutFile,
  type KeptLut,
  keptLut,
  LUT_BROWSER,
  type LutPlaceOf,
  noteLutUsed,
  openLut,
  type Photo,
  putLutOn,
  shortenMiddle,
  smallLutOf,
  takeTool,
  translate,
  usePhotoStore,
} from '@photo/editor';
import {
  isLutStopped,
  type Lut,
  lutFileBytes,
  type SmallLut,
  tableOfSmallLut,
} from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';
import { type LayerValues, ownLayer, selectedLayer } from './layer-values';
import { isBlankBottom } from './stage/counted-picture';
import { type Look, type LookedAt, pressLook } from './stage/looks';

/*
 * Picking a LUT for one place: the photo's own LUT, a LUT layer laid over
 * it, or a new one where it was asked for. The place is the one it was
 * opened for, however the photo changes meanwhile: a layer the first press
 * made is changed by the next, and gone by an Undo, the next makes it again.
 */

/** Where the LUT picked goes. */
export type LutFor =
  /** The photo itself; on top of all it shows where there is no photo under its layers. */
  | { kind: 'whole' }
  /** A LUT layer there is. */
  | { kind: 'step'; stepId: string }
  /** A new layer, `placeOf` the photo as it is then; `letGo`: none was picked. */
  | { kind: 'new'; placeOf: LutPlaceOf; letGo?: () => void };

type LutPick = {
  to: LutFor;
  /** What was selected as it was opened: another thing selected ends it. */
  selection: string;
  /** Whether there is a photo under the layers; null until that is known. */
  blank: boolean | null;
  /** The layer a press made here. */
  made: string | null;
  /** All that is pressed in a row is one undo of this key. */
  key: string;
};

type State = {
  /** By photo, while a LUT is picked for it. */
  picks: Readonly<Record<string, LutPick>>;
  /** The LUT being read to put on, by the photo it goes on. */
  reading: { photoId: string; id: string } | null;
  /** The files that weren't where they were as a LUT was pressed this visit (`fileOfLut`). */
  gone: ReadonlySet<string>;
};

export const useLutPick = create<State>(() => ({
  picks: {},
  reading: null,
  gone: new Set(),
}));

const pickOf = (photoId: string): LutPick | undefined =>
  useLutPick.getState().picks[photoId];

const change = (photoId: string, to: Partial<LutPick>) =>
  useLutPick.setState(({ picks }) =>
    picks[photoId]
      ? { picks: { ...picks, [photoId]: { ...picks[photoId], ...to } } }
      : {},
  );

const selectionOf = (photoId: string) =>
  JSON.stringify(usePhotoStore.getState().photos[photoId]?.selection);

/** Where it goes when it is opened with nothing said of it: the LUT layer selected, else the photo. */
function usualPlace(photo: Photo): LutFor {
  const selected = selectedThing(photo);
  return selected?.toolId === LUT_TOOL && selected !== ownStep(photo, LUT_TOOL)
    ? { kind: 'step', stepId: selected.id }
    : { kind: 'whole' };
}

/** What it is opened for, said before the tool is taken. */
let asked: { photoId: string; to: LutFor } | null = null;

/** Opens the LUTs, to pick one for a place. */
export function pickLutFor(photoId: string, to: LutFor) {
  asked = { photoId, to };
  // Again from the start, though it was open for another place.
  if (pickOf(photoId)) begin(photoId);
  else takeTool(photoId, LUT_BROWSER);
  asked = null;
}

/** The tool is taken in hand. */
export function begin(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  const to = asked?.photoId === photoId ? asked.to : usualPlace(photo);
  useLutPick.setState(({ picks }) => ({
    picks: {
      ...picks,
      [photoId]: {
        to,
        selection: selectionOf(photoId),
        blank: to.kind === 'whole' ? null : false,
        made: null,
        key: `lut-pick:${crypto.randomUUID()}`,
      },
    },
  }));
  if (to.kind !== 'whole') return;
  void isBlankBottom(photo)
    .catch(() => false)
    .then((blank) => change(photoId, { blank }));
}

/** The tool is put down. What was pressed and is still read is put on all the same. */
export function end(photoId: string) {
  const { reading, picks } = useLutPick.getState();
  const { [photoId]: pick, ...rest } = picks;
  useLutPick.setState({ picks: rest });
  if (pick?.to.kind === 'new' && reading?.photoId !== photoId) {
    pick.to.letGo?.();
  }
}

/** Whether what is selected now is still what the LUT is picked for. */
export function isStill(photoId: string): boolean {
  const pick = pickOf(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!pick || !photo) return true;
  const { selection } = photo;
  const same = selectionOf(photoId) === pick.selection;
  if (pick.to.kind === 'step') {
    const { stepId } = pick.to;
    return same && photo.steps.some(({ id }) => id === stepId);
  }
  return (
    same ||
    // The layer it made itself.
    (selection.kind === 'step' && selection.stepId === pick.made) ||
    // The photo pressed, or beside it: the same place.
    (pick.to.kind === 'whole' &&
      (selection.kind === 'source' || selection.kind === 'output'))
  );
}

/** Where a LUT goes on the photo as it is; null until that is known, or once the layer is gone. */
export function placeIn(pick: LutPick, photo: Photo): LutPlace | null {
  const { to, made, blank } = pick;
  if (made && photo.steps.some(({ id }) => id === made)) {
    return { stepId: made };
  }
  if (to.kind === 'new') return to.placeOf(photo);
  if (to.kind === 'whole') {
    return blank === null ? null : lutPlace(photo, blank);
  }
  const { stepId } = to;
  return photo.steps.some(({ id }) => id === stepId) ? { stepId } : null;
}

/** The step a place is, when there is one. */
export const stepAt = (
  photo: Pick<PhotoDocument, 'steps'>,
  place: LutPlace | null,
): Step | undefined =>
  place && 'stepId' in place
    ? photo.steps.find(({ id }) => id === place.stepId)
    : undefined;

/** Where among the photo's steps it is. */
const indexAt = (photo: Pick<PhotoDocument, 'steps'>, place: LutPlace) =>
  'stepId' in place
    ? photo.steps.findIndex(({ id }) => id === place.stepId)
    : place.index;

/** The step whose picture a LUT there recolors: `source`, the photo as opened. */
export const intoOf = (
  photo: Pick<PhotoDocument, 'steps'>,
  place: LutPlace,
): string => photo.steps[indexAt(photo, place) - 1]?.id ?? 'source';

/** The first step over a place (it with them) that runs a model again for each picture under it. */
export const modelOver = (photo: Photo, index: number): Step | undefined =>
  photo.steps.slice(index).find((step) => runsModel(photo, step));

export const modelOverLut = (photo: Photo, place: LutPlace) =>
  modelOver(photo, indexAt(photo, place));

/** A small table as the file a LUT's step names. */
const fileOf = (small: SmallLut) =>
  new Blob([lutFileBytes(tableOfSmallLut(small)) as Uint8Array<ArrayBuffer>]);

/** The photo with a kept LUT there by its small table; its file isn't read. */
async function withSmall(
  photo: Photo,
  table: string,
  place: LutPlace,
): Promise<LookedAt | null> {
  const small = await smallLutOf(table);
  if (!small) return null;
  const asset = `look-${table}`;
  const edit = putLut(photo, { name: '', asset }, place);
  return (
    edit && {
      steps: edit.steps,
      groups: edit.groups ?? photo.groups,
      assets: { [asset]: fileOf(small) },
    }
  );
}

/** The cell of no LUT. */
export const NO_LUT_CELL = 'none';

/** What a cell of the grid shows on the stage: a kept LUT, or none. */
export function lutLook(photoId: string, lut: KeptLut | null): Look | null {
  const pick = pickOf(photoId);
  if (!pick) return null;
  const placeOf = (photo: Photo) => placeIn(pickOf(photoId) ?? pick, photo);
  return {
    photoId,
    key: lut ? `lut:${lut.table}` : NO_LUT_CELL,
    make(photo) {
      const place = placeOf(photo);
      const step = stepAt(photo, place);
      if (!place) return null;
      if (lut) {
        const now = step?.enabled && (step.values.lut as Lut | undefined);
        // It is on the photo: the photo itself, its file's own table.
        return now && now.asset === lut.table
          ? null
          : withSmall(photo, lut.table, place);
      }
      const edit = step?.enabled ? takeLutOff(photo, step.id) : null;
      return edit && { steps: edit.steps, groups: edit.groups ?? photo.groups };
    },
  };
}

/**
 * The same place once a LUT is read, whatever was done to the photo
 * meanwhile: the step it was, null when that is gone; among the photo's own
 * settings; or over the step that was under it.
 */
function heldPlace({ pick, photo, place, blank }: Here): LutPlaceOf {
  if ('stepId' in place) {
    return (now) =>
      now.steps.some(({ id }) => id === place.stepId) ? place : null;
  }
  if (pick.to.kind === 'whole') return (now) => lutPlace(now, blank);
  const under = photo.steps[place.index - 1]?.id;
  if (!under) return () => ({ ...place, index: 0 });
  return (now) => {
    const at = now.steps.findIndex(({ id }) => id === under);
    return at < 0 ? null : { ...place, index: at + 1 };
  };
}

/** A photo as a LUT is pressed for it, and where it goes. */
type Here = {
  pick: LutPick;
  photo: Photo;
  place: LutPlace;
  blank: boolean;
};

/** What stops the one being read. */
let stop: AbortController | null = null;

/** The place as soon as it is known; null when it is gone. */
async function placeNow(photoId: string): Promise<Here | null> {
  const pick = pickOf(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!pick || !photo) return null;
  const blank = pick.blank ?? (await isBlankBottom(photo).catch(() => false));
  const place = placeIn({ ...pick, blank }, photo);
  return place && { pick, photo, place, blank };
}

/**
 * Puts a kept LUT on: its file is read whole now, the one before it no
 * longer. Leaving the grid or the photo doesn't stop it. One whose file is
 * gone is said to be, the photo as it was.
 */
export async function pressLut(photoId: string, lut: KeptLut) {
  stop?.abort();
  const mine = new AbortController();
  stop = mine;
  const look = lutLook(photoId, lut);
  const now = await placeNow(photoId);
  if (!now || !look || mine.signal.aborted) return;
  const { pick } = now;
  const placeOf = heldPlace(now);
  const { id } = lut;
  useLutPick.setState({ reading: { photoId, id } });
  await lookWhile(now, look, async () => {
    try {
      const opened = await openLut(id, mine.signal);
      if (mine.signal.aborted) return;
      setGone(lut, !opened);
      if (!opened) {
        sayGone(photoId, lut);
        return;
      }
      const stepId = await putLutOn(photoId, opened, {
        placeOf,
        key: pick.key,
        // At once: what is selected with it doesn't end the picking.
        onPut: (made) => change(photoId, { made }),
      });
      if (stepId) noteLutUsed(id);
    } catch (error) {
      if (isLutStopped(error) || mine.signal.aborted) return;
      toast.add({
        type: 'error',
        title: translate('Couldn’t read {name}', { name: lut.name }),
        description:
          error instanceof Error ? translate(error.message) : undefined,
      });
    } finally {
      if (stop === mine) {
        stop = null;
        useLutPick.setState({ reading: null });
      }
    }
  });
}

/**
 * What is pressed shows until the photo itself does. Not under a step that
 * runs a model: the press alone runs it, once.
 */
const lookWhile = (
  { photo, place }: Here,
  look: Look,
  put: () => Promise<void>,
): Promise<void> => (modelOverLut(photo, place) ? put() : pressLook(look, put));

/** What a kept LUT is read from: put in again from elsewhere, it is another. */
const fileOfLut = ({ id, ref }: KeptLut) => ref ?? id;

/** Whether a LUT's file isn't where it was, as a press found. */
export const isGone = (gone: ReadonlySet<string>, lut: KeptLut) =>
  gone.has(fileOfLut(lut));

function setGone(lut: KeptLut, gone: boolean) {
  const file = fileOfLut(lut);
  useLutPick.setState((state) => {
    if (state.gone.has(file) === gone) return {};
    const next = new Set(state.gone);
    if (gone) next.add(file);
    else next.delete(file);
    return { gone: next };
  });
}

/** Asks for the file of a LUT that isn't where it was, and puts it on if it is still being picked for the photo. */
export async function findAndPress(photoId: string, id: string) {
  if (!(await findLutFile(id))) return;
  const found = keptLut(id);
  if (found && pickOf(photoId)) await pressLut(photoId, found);
}

const sayGone = (photoId: string, { id, name }: KeptLut) => {
  const notice = toast.add({
    type: 'warning',
    title: translate('The file of {name} isn’t where it was', {
      name: shortenMiddle(name),
    }),
    description: translate(
      'Find it, or if its whole folder was moved, add that folder again.',
    ),
    timeout: 10_000,
    actionProps: {
      children: translate('Find its file'),
      onClick: () => {
        toast.close(notice);
        void findAndPress(photoId, id);
      },
    },
  });
};

/** Takes the LUT there off, its layer with it; one undo with what was pressed before it. */
export async function pressNoLut(photoId: string) {
  stop?.abort();
  const look = lutLook(photoId, null);
  const now = await placeNow(photoId);
  if (!now || !look) return;
  const { pick, photo, place } = now;
  const step = stepAt(photo, place);
  if (!step) return;
  await lookWhile(now, look, async () => {
    const { edit } = usePhotoStore.getState();
    let held = false;
    edit(photoId, (latest) => {
      const off = takeLutOff(latest, step.id);
      held = !off && latest.steps.some(({ id }) => id === step.id);
      // What was selected as the LUTs were opened, so they stay open.
      return (
        off && {
          ...off,
          selection:
            step.id === pick.made && !isOwnLut(latest, step)
              ? JSON.parse(pick.selection)
              : off.selection,
          key: pick.key,
          mergeAnyTime: true as const,
        }
      );
    });
    if (held) {
      toast.add({
        type: 'info',
        title: translate('The LUT on this photo is locked'),
        description: translate('Unlock its layer to change it.'),
      });
    }
  });
}

const isOwnLut = (photo: Photo, step: Step) =>
  ownStep(photo, LUT_TOOL)?.id === step.id;

/** The kept LUT that is on the photo there: by its name among those of the same table. */
export function lutOn(
  photo: Photo,
  place: LutPlace | null,
  luts: readonly KeptLut[],
): KeptLut | null {
  const on = stepAt(photo, place)?.values.lut as Lut | undefined;
  if (!on?.asset) return null;
  const same = luts.filter((lut) => lut.table === on.asset);
  return same.find((lut) => lut.name === on.name) ?? same[0] ?? null;
}

/** The LUT step's values to set; without one, those a new one starts with. */
export const lutLayer = (photo: Photo, step: Step | undefined): LayerValues =>
  step && !isOwnLut(photo, step)
    ? selectedLayer(photo, step)
    : ownLayer(step ? photo : { ...photo, steps: [] }, LUT_TOOL);
