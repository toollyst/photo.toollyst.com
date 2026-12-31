import {
  type Area,
  type AreaShape,
  type FoundSurface,
  FULL_PLACEMENT,
  FULL_RECT,
  faceOutline,
  findSurface,
  firstLaid,
  type Laid,
  laidPlacement,
  movesPicture,
  normalizeLaid,
  type OnFace,
  type PathData,
  type Placement,
  polylineOf,
  type Rect,
  type Size,
  type Surface,
  type SurfaceXY,
  sameData,
  surfaceAspect,
  surfaceNumbers,
  surfaceOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { areaEdgeFor, areaLooks, sampledNow } from '../area/area';
import { foundIn } from '../area/pick';
import type { PhotoDocument, Step } from '../document';
import { type Edit, toolStep } from '../edit';
import { groupIntoBoard, moveIntoBoard, ungroup } from '../edits';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { boardOnItsArt } from '../photo/distort';
import {
  aloneThings,
  BOARD_TOOL,
  groupChain,
  groupSpan,
  inGroup,
  isStepLocked,
  ownStepOf,
  parentOf,
} from '../read';

/*
 * Illustrator's Mockup, and Photoshop's design on a shirt: art laid on a
 * face of something in the photo, taking its shading and bending with its
 * folds. The art's layer shows only its art (`source`), bent as it lies on
 * the face (`laid`), in a layer that multiplies it with what is under (or
 * screens it, on what is dark) inside the face's outline, with a Displace
 * over it moved by the picture under, smoothed and around its average light.
 * Each part stays a layer and its values, to change by hand; and the face is
 * kept, so the art goes on sliding over it whenever it is taken up again.
 */

/** How far the folds move the art, as Displace's scales; 10 at first. */
export const MOCKUP_STRENGTH = 10;

const DISPLACE = 'layer:displace';

/** How a mockup mixes with what is under it: darkening what is light, or lighting up what is dark. */
export type MockupBlend = 'multiply' | 'screen';

/** Art on a face: the layer holding it all, the art's own in it, and its values. */
export type Mockup = {
  id: string;
  artId: string;
  own: Step;
  outer: Step;
  /** The Displace over it; none when it was taken off by hand. */
  folds: Step | null;
  laid: Laid;
};

const laidOf = (step: Step | undefined): Laid | null =>
  normalizeLaid(step?.values.laid);

/** The mockup that `id` (a step, or a layer's id) is, or is in; null when it is in none. */
export function mockupOf(photo: PhotoDocument, id: string): Mockup | null {
  const step = photo.steps.find((each) => each.id === id);
  const chain = groupChain(photo.groups, step ? step.groupId : id);
  const artId =
    chain.find((each) => laidOf(ownStepOf(photo, each))) ??
    // The layer that holds one.
    Object.values(photo.groups).find(
      ({ id: each, parent }) =>
        parent !== undefined &&
        parent === chain[0] &&
        laidOf(ownStepOf(photo, each)),
    )?.id;
  const outerId = artId && parentOf(photo.groups, artId);
  if (!artId || !outerId) return null;
  const [own, outer] = [ownStepOf(photo, artId), ownStepOf(photo, outerId)];
  const laid = laidOf(own);
  if (!own || !outer || !laid) return null;
  const folds =
    photo.steps.find(
      ({ groupId, toolId }) => groupId === outerId && toolId === DISPLACE,
    ) ?? null;
  return { id: outerId, artId, own, outer, folds, laid };
}

/** Every mockup of the photo, from the bottom. */
export const mockupsOf = (photo: PhotoDocument): Mockup[] =>
  photo.steps.flatMap((step) =>
    step.toolId === BOARD_TOOL && step.groupId && step.values.laid
      ? (mockupOf(photo, step.groupId) ?? [])
      : [],
  );

const withValues = (step: Step, values: Record<string, unknown>): Step => ({
  ...step,
  values: { ...step.values, ...values },
});

/** The art's layer as it lies; null when that is no face, or nothing of a picture. */
function laidStep(own: Step, laid: Laid, frame: Size): Step | null {
  const placement = laidPlacement(laid, frame);
  return placement && withValues(own, { laid, placement });
}

const outlineOf = (face: number[], frame: Size): PathData | null => {
  const surface = surfaceOf(face, frame);
  return surface && faceOutline(surface);
};

/** Art seen only on its face. */
const clippedTo = (maskPath: PathData | null) =>
  maskPath ? { mask: 'path', maskPath, maskFeather: 0, maskInvert: false } : {};

/**
 * The art's own layer, at the top of the stack but for what is over it: a
 * thing alone on its layer is that layer; several, or one among others, go
 * on one of their own.
 */
function artLayer(
  photo: PhotoDocument,
  ids: readonly string[],
): { photo: PhotoDocument; id: string } | null {
  let now = photo;
  const wrap = (which: string[]) => {
    const name =
      now.groups[which[0]]?.name ??
      Object.values(now.groups).find(
        ({ id }) =>
          id === now.steps.find((step) => step.id === which[0])?.groupId,
      )?.name ??
      'Layer';
    const made = groupIntoBoard(now, which, name);
    if (made?.selection.kind !== 'step') return null;
    const { stepId } = made.selection;
    now = { ...now, steps: made.steps, groups: made.groups ?? now.groups };
    return made.steps.find((each) => each.id === stepId)?.groupId ?? null;
  };
  const only = ids.length === 1 ? ids[0] : undefined;
  const step = photo.steps.find((each) => each.id === only);
  let id: string | null = null;
  if (only && photo.groups[only]?.board) id = only;
  else if (step?.toolId === BOARD_TOOL) id = step.groupId ?? null;
  else if (step) id = aloneThings(photo).get(step.id) ?? null;
  id ??= wrap([...ids]);
  if (!id) return null;
  const own = ownStepOf(now, id);
  if (!own || isStepLocked(now, own)) return null;
  // One moved or bent as one picture already is, as it is, what is laid.
  const placement = own.values.placement as Placement | undefined;
  if (placement && movesPicture(placement, own.values.source as Rect)) {
    id = wrap([id]);
    if (!id) return null;
  }
  // On another layer it would mix with that alone, not with the photo.
  if (parentOf(now.groups, id)) {
    const out = moveIntoBoard(now, id, null);
    if (!out) return null;
    now = { ...now, steps: out.steps, groups: out.groups ?? now.groups };
  }
  return { photo: now, id };
}

/** Where art goes: a face of the picture, and what else is said of it. */
export type Onto = {
  face: Surface;
  /** Where on it, and how wide for how high there; what is left out as it is laid first. */
  at?: Partial<OnFace> & { aspect?: number };
  blend?: MockupBlend;
  /** How far its folds move the art, 0–100. */
  strength?: number;
};

/**
 * Lays art (`ids`: a layer, or things) on a face of something in the photo.
 * One undo; the result is the id of the layer holding it. Null when there is
 * nothing to lay (locked, or it draws nothing) or the face isn't one.
 */
export function layOn(
  photo: PhotoDocument,
  ids: readonly string[],
  { face, at, blend = 'multiply', strength = 0 }: Onto,
  frame: Size,
): Edit<string> | null {
  const art = artLayer(photo, ids);
  if (!art) return null;
  // The layer shows only its art, where it is: then the face bends it.
  const shown = boardOnItsArt(art.photo, art.id, frame);
  const own = shown && ownStepOf(shown, art.id);
  if (!shown || !own) return null;
  const source = own.values.source as Rect;
  const aspect =
    at?.aspect ??
    (source.width * frame.width) / Math.max(1e-6, source.height * frame.height);
  const numbers = surfaceNumbers(face);
  const laid = normalizeLaid({
    ...firstLaid(face, aspect),
    ...at,
    aspect,
    face: numbers,
    wide: surfaceAspect(face),
  });
  const bent = laid && laidStep(own, laid, frame);
  if (!bent) return null;
  const steps = shown.steps.map((step) => (step.id === own.id ? bent : step));
  const name = art.photo.groups[art.id].name;
  const wrapped = groupIntoBoard(
    { ...shown, steps },
    [art.id],
    `${name} mockup`,
  );
  const groups = wrapped?.groups;
  const outer = groups?.[art.id]?.parent;
  const displace = getTool(DISPLACE);
  if (!wrapped || !groups || !outer || !displace) return null;
  const outerOwn = ownStepOf({ steps: wrapped.steps }, outer);
  const span = groupSpan({ steps: wrapped.steps, groups }, outer);
  if (!outerOwn || !span) return null;
  const folds: Step = toolStep(
    displace,
    {
      from: 'under',
      centered: true,
      smooth: 2,
      horizontal: strength,
      vertical: strength,
    },
    [],
    outer,
  );
  const made = wrapped.steps.map((step) =>
    step.id === outerOwn.id
      ? withValues(step, {
          blend,
          ...clippedTo(outlineOf(numbers, frame)),
        })
      : step,
  );
  made.splice(span.end + 1, 0, folds);
  return {
    label: 'Mockup',
    steps: made,
    groups,
    selection: { kind: 'group', groupId: outer },
    result: outer,
  };
}

/**
 * The layer `id` put on the photo exactly at `corners` (4 points, 0–1 of the
 * picture, from top left, clockwise), multiplied with what is under it and
 * bent by its folds `strength` (0–100) much. As `layOn`; null when it is a
 * mockup already.
 */
export function makeMockup(
  photo: PhotoDocument,
  id: string,
  corners: readonly number[],
  frame: Size,
  strength = MOCKUP_STRENGTH,
): Edit<string> | null {
  const face = surfaceOf([...corners], frame);
  if (!face || face.round || mockupOf(photo, id)) return null;
  const at = { u: 0.5, v: 0.5, size: 1, turn: 0, aspect: surfaceAspect(face) };
  return layOn(photo, [id], { face, at, strength }, frame);
}

/**
 * The art somewhere else on its face, or the face another: what isn't said
 * stays. One drag is one undo. Null for no mockup, a locked one, no face.
 */
export function setLaid(
  photo: PhotoDocument,
  id: string,
  change: Partial<Laid>,
  frame: Size,
): Edit<string> | null {
  const mockup = mockupOf(photo, id);
  if (!mockup || isStepLocked(photo, mockup.own)) return null;
  const { own, outer, laid: was } = mockup;
  const onto = change.face ? surfaceOf(change.face, frame) : null;
  const laid = normalizeLaid({
    ...was,
    ...change,
    ...(onto ? { wide: surfaceAspect(onto) } : {}),
  });
  const next = laid && laidStep(own, laid, frame);
  if (!laid || !next || sameData(laid, was)) return null;
  const before = outlineOf(was.face, frame);
  // A mask made by hand meanwhile is the person's.
  const clip =
    !sameData(laid.face, was.face) && sameData(outer.values.maskPath, before)
      ? { maskPath: outlineOf(laid.face, frame) }
      : null;
  return {
    label: 'Mockup',
    steps: photo.steps.map((step) => {
      if (step.id === own.id) return next;
      return clip && step.id === outer.id ? withValues(step, clip) : step;
    }),
    selection: photo.selection,
    key: `mockup:${mockup.id}`,
    live: true,
    result: mockup.id,
  };
}

/** What can be changed of a mockup: its face, where the art lies on it, how far its folds move it, how it mixes with what is under it. */
export type MockupChange = Partial<Laid> & {
  strength?: number;
  blend?: MockupBlend;
};

/** Changes a mockup in one edit. Null for no mockup, a locked one, or nothing changed. */
export function setMockup(
  photo: PhotoDocument,
  id: string,
  { strength, blend, ...laid }: MockupChange,
  frame: Size,
): Edit<string> | null {
  const mockup = mockupOf(photo, id);
  if (!mockup || isStepLocked(photo, mockup.own)) return null;
  const { folds, outer } = mockup;
  const from = setLaid(photo, id, laid, frame)?.steps ?? photo.steps;
  const steps = from.map((step) => {
    if (step.id === folds?.id && strength !== undefined)
      return withValues(step, { horizontal: strength, vertical: strength });
    return step.id === outer.id && blend ? withValues(step, { blend }) : step;
  });
  if (sameData(steps, photo.steps)) return null;
  return {
    label: 'Mockup',
    steps,
    selection: photo.selection,
    key: `mockup:${mockup.id}`,
    live: true,
    result: mockup.id,
  };
}

/** The art off its face: on its own layer, where and as it was before. */
export function takeOffFace(photo: PhotoDocument, id: string): Edit | null {
  const mockup = mockupOf(photo, id);
  if (!mockup || isStepLocked(photo, mockup.own)) return null;
  const { own, folds, artId } = mockup;
  const steps = photo.steps.flatMap((step): Step[] => {
    if (step.id === folds?.id) return [];
    if (step.id !== own.id) return [step];
    return [
      withValues(step, {
        laid: null,
        placement: FULL_PLACEMENT,
        source: FULL_RECT,
      }),
    ];
  });
  const made = ungroup({ ...photo, steps }, mockup.id);
  return (
    made && {
      ...made,
      label: 'Take off mockup',
      selection: { kind: 'group', groupId: artId },
    }
  );
}

/** Whether a place of the picture (pixels) is on a face. */
const isOn = (surface: Surface, [x, y]: SurfaceXY): boolean => {
  const outline = longest(faceOutline(surface), surface.frame);
  let inside = false;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax)
      inside = !inside;
  });
  return inside;
};

/** The face of the topmost mockup at a place (0–1): more art goes on the same. */
export function faceAt(
  photo: PhotoDocument,
  at: { x: number; y: number },
  frame: Size,
): Surface | null {
  for (const { laid } of mockupsOf(photo).reverse()) {
    const surface = surfaceOf(laid.face, frame);
    if (surface && isOn(surface, [at.x * frame.width, at.y * frame.height]))
      return surface;
  }
  return null;
}

/** The longest outline of an edge, in pixels. */
function longest(edge: PathData, { width, height }: Size): SurfaceXY[] {
  let most = 0;
  let line: SurfaceXY[] = [];
  for (const each of edge) {
    const walked =
      each.closed &&
      polylineOf(each, ({ x, y }) => ({ x: x * width, y: y * height }));
    if (!walked) continue;
    const long = walked.sums[walked.sums.length - 1];
    if (long <= most) continue;
    most = long;
    line = walked.xs.slice(0, -1).map((x, i) => [x, walked.ys[i]]);
  }
  return line;
}

/** Below this light (0–1, as it is seen), what art is on is dark: it is lit up rather than darkened. */
const DARK = 0.3;
/** A picture looked at for how light a face is, on its long side. */
const LOOKED = 256;

/** How light the picture is on a face: the middle of its pixels, 0–1 as they are seen. */
export function lightOn(
  { frame, ...face }: Surface,
  drawn: { width: number; height: number; data: Uint8ClampedArray },
): number | null {
  const { width, height, data } = drawn;
  const small = surfaceOf(surfaceNumbers({ frame, ...face }), drawn);
  if (!small) return null;
  const xs = small.corners.map((p) => p[0]);
  const ys = [...small.corners, ...(small.round ?? [])].map((p) => p[1]);
  const lights: number[] = [];
  for (
    let y = Math.max(0, Math.floor(Math.min(...ys)));
    y < Math.min(height, Math.max(...ys));
    y++
  )
    for (
      let x = Math.max(0, Math.floor(Math.min(...xs)));
      x < Math.min(width, Math.max(...xs));
      x++
    ) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128 || !isOn(small, [x + 0.5, y + 0.5])) continue;
      lights.push(
        (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255,
      );
    }
  return lights.length
    ? lights.sort((a, b) => a - b)[lights.length >> 1]
    : null;
}

type FacePorts = Pick<
  PhotoPorts,
  'frame' | 'answer' | 'combine' | 'areaOutline'
>;

const alone = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** The face of what an area of the photo shows; `at`, where it was pressed (0–1). */
async function faceIn(
  photo: PhotoDocument,
  area: Area | null,
  ports: FacePorts,
  at?: { x: number; y: number },
): Promise<(FoundSurface & { shape?: AreaShape }) | null> {
  const { frame } = ports;
  const edge = area && (await areaEdgeFor({ ...photo, area }, ports));
  return (
    edge &&
    findSurface(
      longest(edge, frame),
      frame,
      at && [at.x * frame.width, at.y * frame.height],
    )
  );
}

/** A face narrower than this share of the photo's shorter side is likelier a letter on the thing pressed. */
const LETTER = 0.08;

/**
 * The face of the thing pressed on, seen without the art itself. A press on
 * a letter of a sign, or a label of a bottle, finds that first: where it has
 * no face, or next to none, what it is a part of is looked at.
 */
async function faceOfThing(
  photo: PhotoDocument,
  at: { x: number; y: number },
  without: string[],
  ports: FacePorts,
): Promise<(FoundSurface & { shape?: AreaShape }) | null> {
  const asked = sampledNow<AreaShape>(photo, {
    kind: 'object',
    at,
  } as AreaShape) as Extract<AreaShape, { kind: 'object' }>;
  const seen: AreaShape = { ...asked, without };
  const first = await foundIn(photo, seen, ports);
  if (first?.shape.kind !== 'object') return null;
  const { takes = [], shape } = first;
  const from = shape.take ? takes.indexOf(shape.take) : -1;
  const short = Math.min(ports.frame.width, ports.frame.height);
  let best: (FoundSurface & { shape?: AreaShape }) | null = null;
  // That, then what it is a part of.
  for (const take of [shape.take, ...takes.slice(from + 1)]) {
    const each =
      take === shape.take
        ? first
        : await foundIn(photo, { ...seen, take } as AreaShape, ports);
    const found = each && (await faceIn(photo, alone(each.shape), ports, at));
    if (!each || !found) continue;
    const made = { ...found, shape: each.shape };
    if (found.sure && narrowest(found.surface) > short * LETTER) return made;
    if (!best || (found.sure && !best.sure)) best = made;
  }
  return best;
}

const narrowest = ({ corners }: Surface): number =>
  Math.min(
    ...corners.map(([x, y], i) => {
      const [nx, ny] = corners[(i + 1) % 4];
      return Math.hypot(nx - x, ny - y);
    }),
  );

/** What art is laid on: the thing at a place (0–1), what is selected, or a face told by its numbers. */
export type LayWhere =
  | { at: { x: number; y: number } }
  | { selected: true }
  | { face: number[] };

/**
 * Lays art on what is there (`where`): its face is found by its outline, and
 * how it mixes by how light it is. A thing with no face (a shirt) takes it in
 * a box where it was pressed, bent by its folds. Of one laid already, the art
 * goes to the other face. The result is the id of the layer holding it.
 */
export async function layFlow(
  photo: PhotoDocument,
  ids: readonly string[],
  where: LayWhere,
  ports: Pick<
    PhotoPorts,
    'frame' | 'answer' | 'combine' | 'areaOutline' | 'pixels'
  >,
  more: Omit<Onto, 'face'> = {},
): Promise<Flow<string>> {
  const { frame } = ports;
  const laid = ids.length === 1 ? mockupOf(photo, ids[0]) : null;
  const mine = photo.steps.filter((step) =>
    laid
      ? inGroup(photo, step, laid.id)
      : ids.some((id) => step.id === id || inGroup(photo, step, id)),
  );
  if (!mine.length) return { problem: 'nothing' };
  const mineIds = mine.map(({ id }) => id);
  let face = 'face' in where ? surfaceOf(where.face, frame) : null;
  if ('at' in where)
    face = faceAt(withoutSteps(photo, mineIds), where.at, frame);
  let sure = 1;
  let shape: AreaShape | null = null;
  if (!face && !('face' in where)) {
    const found =
      'at' in where
        ? await faceOfThing(photo, where.at, mineIds, ports)
        : await faceIn(photo, photo.area ?? null, ports);
    if (!found) return { problem: 'empty' };
    ({ surface: face, sure } = found);
    shape = found.shape ?? null;
  }
  if (!face) return { problem: 'nothing' };
  const onto = face;
  const under = withoutSteps(photo, mineIds);
  const light = more.blend
    ? null
    : lightOn(onto, await ports.pixels(under, LOOKED));
  const blend: MockupBlend =
    more.blend ?? ((light ?? 1) < DARK ? 'screen' : 'multiply');
  // What has no straight or round face is soft, and folds.
  const strength = more.strength ?? (sure ? undefined : MOCKUP_STRENGTH);
  const reads = {
    steps: mineIds,
    also: (now: PhotoDocument) => {
      const left = withoutSteps(now, mineIds);
      const area = shape ? alone(shape) : 'selected' in where ? now.area : null;
      return [left.steps.length, area && areaLooks(left, area)];
    },
  };
  return guarded(photo, reads, (now) => {
    const { at } = more;
    if (!laid)
      return layOn(now, ids, { face: onto, at, blend, strength }, frame);
    const made = setMockup(
      now,
      laid.id,
      {
        ...firstLaid(onto, laid.laid.aspect),
        ...at,
        face: surfaceNumbers(onto),
        blend,
        strength,
      },
      frame,
    );
    return made && { ...made, key: undefined, live: undefined };
  });
}

const withoutSteps = (
  photo: PhotoDocument,
  ids: readonly string[],
): PhotoDocument => ({
  ...photo,
  steps: photo.steps.filter((step) => !ids.includes(step.id)),
});
