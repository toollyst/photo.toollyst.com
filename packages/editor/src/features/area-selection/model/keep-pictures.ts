import {
  areaAsKept,
  areaSeen,
  askedOfShort,
  canvasChange,
  coverMaskFlow,
  covers,
  drawPieces,
  type Flow,
  hasLooseEdge,
  isFlowProblem,
  isMaskShort,
  keepEdgesFlow,
  type PhotoDocument,
  picturesNow,
  piecesToDraw,
} from '@photo/doc';
import { type Area, type AreaShape, sameData } from '@photo/engine';

import {
  letAssetsGo,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { modelsHere } from '../../../shared/models';
import { heldTool, toolOf, useTools } from '../../../shared/tools';
import { useEdgeHand } from './edging';
import { itemsOf } from './made-of';
import { asDrawn, maskKey, useHeldMasks, waitForKept } from './masks';

/*
 * What a selection and a mask came to is kept with them once the hand
 * rests, so nothing under them, no crop and no opening again has it found
 * another time: the pictures of what is selected (`doc`'s `area-kept.ts`),
 * and an edge refined on a mask. A crop, or a change to what it was found
 * in, that comes first is waited for by neither: the selection is drawn as
 * it was before that, and goes with it.
 * And once a crop let out shows more than what was found, that is found
 * there as well. All of it is part of the edit that was made, never one of
 * its own; until then, all is drawn from its values: slower, never wrong.
 * No model is downloaded for it.
 */

/** Nothing else was done for this long (ms): the hand rests. */
const RESTED = 300;
/** Longer for what is selected: strokes, and things picked, come one after another. */
const SELECTED = 900;

type Now = {
  timer: ReturnType<typeof setTimeout> | undefined;
  working: boolean;
  /** The photo before a crop, or a change to what its selection was found in, that came while that was not drawn yet. */
  before: Photo | null;
  /** What was asked for, and isn't again: a step, as it was then, and pieces of a selection, by name. */
  asked: { steps: WeakSet<object>; selected: string };
};

const photosNow = new Map<string, Now>();

function nowOf(photoId: string): Now {
  let now = photosNow.get(photoId);
  if (!now) {
    now = {
      timer: undefined,
      working: false,
      before: null,
      asked: { steps: new WeakSet(), selected: '' },
    };
    photosNow.set(photoId, now);
  }
  return now;
}

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** Whether a hand is still at it, or its picture is on its way. */
const isBusy = (photoId: string) =>
  useTools.getState().following ||
  useEdgeHand.getState().on === photoId ||
  usePhotoStore.getState().computing[photoId];

/** Whether a crop is still being set: what comes to light may go again. */
function isFramed(photoId: string): boolean {
  const tool = toolOf(heldTool(photoId));
  return !!tool && 'frames' in tool && !!tool.frames;
}

const isHere = (photo: PhotoDocument, area: Area) =>
  modelsHere(itemsOf(areaAsKept(photo, area)));

/** The selection that is to be drawn, and the saved ones, where their models are here. */
async function canDraw(photo: Photo): Promise<boolean> {
  if (!piecesToDraw(photo).length) return false;
  const areas = [
    ...(photo.area ? [photo.area] : []),
    ...(photo.channels ?? []).map(({ area }) => area),
  ];
  const here = await Promise.all(areas.map((area) => isHere(photo, area)));
  return here.every(Boolean);
}

/** What of the selection is to be drawn, by name; '' when nothing is. */
const toDraw = (photo: PhotoDocument) =>
  piecesToDraw(photo)
    .map(({ name }) => name)
    .join(' ');

/** Draws what `photo` has selected, and keeps it with the photo as it is by then. */
async function keepSelected(photoId: string, photo: Photo) {
  const now = nowOf(photoId);
  // The saved ones stay by as well: what they need goes on.
  const isWanted = () => {
    const { area, channels } = photoOf(photoId) ?? {};
    return area === photo.area || now.before === photo || !!channels?.length;
  };
  const { drawn, assets } = await drawPieces(
    photo,
    photoPorts(photoId),
    isWanted,
  );
  const latest = photoOf(photoId);
  const own = new Map(latest?.drawn?.map(({ of, shape }) => [of, shape]));
  const pictures = latest
    ? picturesNow(photo, latest, latest.source, drawn).filter(
        // One of less of the picture than what is there says nothing more.
        ({ of, shape }) => {
          const there = own.get(of);
          return !there || covers(shape) || !covers(there);
        },
      )
    : [];
  if (latest && pictures.length) {
    const put = () =>
      usePhotoStore.getState().keep(photoId, (as) => ({
        label: '',
        steps: as.steps,
        selection: as.selection,
        drawn: [...pictures, ...(as.drawn ?? [])],
        result: undefined,
      }));
    // Found further than it was, it is another mask.
    if (pictures.some(({ of }) => own.has(of))) put();
    else asDrawn(photoId, put);
  }
  letAssetsGo(assets);
}

const alone = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** The next mask with something to be drawn and kept: an edge, or what a crop let out. */
async function nextMask(
  photo: Photo,
  asked: WeakSet<object>,
): Promise<Promise<Flow<string>> | null> {
  const ports = photoPorts(photo.id);
  for (const step of photo.steps) {
    if (asked.has(step)) continue;
    if (!isFramed(photo.id) && isMaskShort(photo, step.id)) {
      const items = askedOfShort(photo, step.id).flatMap((shape) =>
        itemsOf(alone(shape)),
      );
      if (await modelsHere(items)) {
        asked.add(step);
        return coverMaskFlow(photo, step.id, ports);
      }
    }
    if (hasLooseEdge(photo, step.id)) {
      asked.add(step);
      return keepEdgesFlow(photo, step.id, ports);
    }
  }
  return null;
}

/** Whether what is selected has its line on the screen, or isn't on it at all: that is drawn first. */
function isShown(photo: Photo): boolean {
  if (!photo.area || usePhotoStore.getState().activeId !== photo.id) {
    return true;
  }
  const held = useHeldMasks.getState()[maskKey(photo.id, 'photo')];
  return held?.area === photo.area;
}

/** Does the next thing there is to keep; true when there may be more. */
async function step(photoId: string, now: Now): Promise<boolean> {
  const photo = photoOf(photoId);
  if (!photo) return false;
  const { before } = now;
  if (before) {
    try {
      await keepSelected(photoId, before);
    } finally {
      if (now.before === before) now.before = null;
      waitForKept(photoId, false);
    }
    return true;
  }
  const { asked } = now;
  const selected = isFramed(photoId) ? '' : toDraw(photo);
  // Drawn, it is asked for again only once a crop lets out more.
  if (!selected) asked.selected = '';
  if (selected && selected !== asked.selected && isShown(photo)) {
    if (await canDraw(photo)) {
      asked.selected = selected;
      await keepSelected(photoId, photo);
      return true;
    }
  }
  const flow = await await nextMask(photo, asked.steps);
  if (!flow || isFlowProblem(flow)) return false;
  usePhotoStore.getState().keep(photoId, flow.make);
  letAssetsGo(flow.assets);
  return true;
}

async function keepWhatRests(photoId: string) {
  const now = nowOf(photoId);
  if (now.working || isBusy(photoId)) return;
  now.working = true;
  let more = false;
  try {
    more = await step(photoId, now);
  } catch (error) {
    // Drawn from its values.
    console.warn(error);
  } finally {
    now.working = false;
  }
  if (more) look(photoId, 0);
}

function look(photoId: string, rest = RESTED) {
  const now = nowOf(photoId);
  clearTimeout(now.timer);
  now.timer = setTimeout(() => void keepWhatRests(photoId), rest);
}

/** Whether what is selected is found in the same as before. */
const looksSame = ({ area, ...photo }: Photo, was: Photo) =>
  !area || sameData(areaSeen(photo, area).at, areaSeen(was, area).at);

/** The photo a selection was found in changed before it was drawn: it is drawn as it was, first. */
async function noteChange(photo: Photo, was: Photo) {
  const now = nowOf(photo.id);
  if (now.before || !photo.area || !was.area) return;
  if (photo.steps === was.steps || !piecesToDraw(was).length) return;
  // All of it is there, as after an Undo.
  if (!piecesToDraw(photo).length) return;
  const how = canvasChange(was, photo, photo.source);
  if (how === 'lost') return;
  if (photo.area === was.area ? looksSame(photo, was) : !how) return;
  now.before = was;
  waitForKept(photo.id, true);
  if (await canDraw(was)) return look(photo.id, 0);
  if (now.before === was) now.before = null;
  waitForKept(photo.id, false);
}

/** Has what a hand or an agent left kept as it rests, on every open photo; until called. */
export function startKeepingPictures(): () => void {
  const lookAt = (photoId: string | null) => photoId && look(photoId);
  const stops = [
    usePhotoStore.subscribe((state, before) => {
      if (state.photos !== before.photos) {
        for (const photo of Object.values(state.photos)) {
          const was = before.photos[photo.id];
          if (photo === was) continue;
          if (was) void noteChange(photo, was);
          look(photo.id, photo.area === was?.area ? RESTED : SELECTED);
        }
        for (const id of photosNow.keys()) {
          if (state.photos[id]) continue;
          clearTimeout(photosNow.get(id)?.timer);
          photosNow.delete(id);
        }
      }
      if (state.computing === before.computing) return;
      for (const id of photosNow.keys()) {
        if (before.computing[id] && !state.computing[id]) look(id);
      }
    }),
    useTools.subscribe((state, before) => {
      const { activeId } = usePhotoStore.getState();
      if (before.following && !state.following) lookAt(activeId);
      // A crop is set: what it lets out is there to stay.
      else if (activeId && state.hands[activeId] !== before.hands[activeId]) {
        lookAt(activeId);
      }
    }),
    useEdgeHand.subscribe((state, before) => {
      if (before.on && !state.on) look(before.on);
    }),
    useHeldMasks.subscribe(() => {
      const { activeId } = usePhotoStore.getState();
      if (activeId) look(activeId, SELECTED);
    }),
  ];
  return () => {
    for (const { timer } of photosNow.values()) clearTimeout(timer);
    photosNow.clear();
    for (const stop of stops) stop();
  };
}
