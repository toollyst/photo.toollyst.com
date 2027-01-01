import { stepLayers } from '@photo/doc';
import {
  boundKey,
  type FieldPin,
  type FormValues,
  isFieldVisible,
  type Line,
  layerIs,
  materialize,
  type PathData,
  type PathXY,
  type Placement,
  parseAspect,
  type Rect,
  type RoundedCorner,
  readPath,
  type Size,
  type StagePlace,
  type ToolRequest,
  toolHandles,
  toolPlaces,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

/**
 * On-canvas handles for a step, when its tool has any the user may drag. Lab
 * shows them all. Given the frame's size, text in a fixed spot gets a box too
 * (`anchored`): dragging it places the text by hand from where it was.
 */
export function stepHandles(step: ToolRequest, lab = false, image?: Size) {
  const tool = getTool(step.toolId);
  const handles = tool ? toolHandles(tool) : null;
  if (!tool || !handles) return null;
  const layers = stepLayers(step) ?? [];
  const values = valuesOf(tool, step);
  const key = boundKey(tool, handles.path);
  const visible =
    key !== undefined && isFieldVisible(tool, key, values, layers);
  const layer = layers.find((l) => l.id === handles.layerId);
  let anchored: { path: string; free: string; value: Placement } | undefined;
  if (!visible && handles.anchor && image && layer && key !== undefined) {
    const anchorKey = boundKey(tool, handles.anchor.path);
    const box = handles.anchor.box(layer.props, image);
    if (
      box &&
      anchorKey !== undefined &&
      isFieldVisible(tool, anchorKey, values, layers)
    ) {
      anchored = {
        path: handles.anchor.path,
        free: handles.anchor.free,
        value: box,
      };
    }
  }
  if (!visible && !anchored && !lab) return null;
  // The picture an overlay's box takes the shape of, while drawn whole.
  const pictures = handles.shapeOfPath
    ? (readPath(layers, handles.shapeOfPath) as string[])
    : [];
  const whole = readPath(layers, handles.fitPath) === 'contain';
  const { scope, shape } = layer?.props ?? {};
  return {
    type: handles.type,
    /** What it does is done within the frame, or outside it, whose shape this is: seen there, not cut out by it. */
    acts: scope ? (shape === 'ellipse' ? 'ellipse' : 'rect') : null,
    path: handles.path,
    shapeOf: whole ? pictures[0] : undefined,
    // The shape of what the box holds when its props tell, e.g. text.
    measured: layer && handles.aspect ? handles.aspect(layer.props) : 0,
    /** It draws a picture: ⌘-dragging a corner bends it (perspective). */
    bends: !!layer && layerIs(layer.kind, 'picture'),
    value: anchored ? anchored.value : readPath(layers, handles.path),
    /** Set while the text sits in a fixed spot: a drag also sets this prop to `free`. */
    anchored: anchored
      ? { path: anchored.path, free: anchored.free }
      : undefined,
    rect: readPath(layers, handles.path) as Rect,
    aspect: handles.aspectPath
      ? parseAspect(readPath(layers, handles.aspectPath))
      : 0,
    label: `${tool.name} frame`,
  };
}

/** Two props' paths: how far across, then how far down. */
type Across = [x: string, y: string];

/**
 * What a step's values draw on the picture, dragged there (the engine's
 * `StagePlace`), as they are now: places 0–1 of the picture, lengths in %
 * of its shorter side, and the props each is held in.
 */
/** What a value is written as, by its props' paths. */
type Setting = (value: number) => [path: string, value: unknown][];

export type StepPlace = { /** What is there, in English. */ label: string } & (
  | {
      type: 'point';
      paths: Across;
      x: number;
      y: number;
      /** No further than the picture's edges. */
      within: boolean;
      /** A line from there to it, or an arrow from it to the picture's middle. */
      line?: { x: number; y: number } | 'to-middle';
    }
  | {
      type: 'zone';
      paths: Across;
      props: { angle: string; sharp: string; fade: string; stretch?: string };
      x: number;
      y: number;
      angle: number;
      sharp: number;
      fade: number;
      stretch?: number;
    }
  | {
      type: 'way';
      props: { angle: string; length: string };
      angle: number;
      length: number;
    }
  | {
      type: 'turn';
      paths: Across;
      prop: string;
      x: number;
      y: number;
      turn: number;
    }
  | {
      type: 'axis';
      paths: Across;
      prop: string;
      x: number;
      y: number;
      /** Degrees clockwise from across. */
      angle: number;
    }
  | {
      type: 'spacing';
      /** What is repeated, 0–1 of the picture. */
      box: Rect;
      /** Across and down, each when there is more than one that way. */
      ways: readonly { way: 'x' | 'y'; prop: string; gap: number }[];
    }
  | {
      type: 'ends';
      prop: string;
      /** 0–1 of the picture. */
      line: Line;
      /** The other line their start is one with: first of the two, it holds that start. */
      joined?: { prop: string; line: Line; first: boolean };
      beside?: {
        prop: string;
        label: string;
        now: number;
        /** Where it is told, in pixels of an image so large. */
        at: (image: Size) => PathXY | null;
        value: (image: Size, at: PathXY) => number;
      };
    }
  | {
      type: 'corners';
      box: Placement;
      /** Of an image so large. */
      of: (image: Size) => {
        size: Size;
        corners: (Omit<RoundedCorner, 'all' | 'alone'> & {
          all: Setting;
          alone?: Setting;
        })[];
      };
    }
  | {
      type: 'arc';
      box: Placement;
      props: { start: string; end: string };
      /** Degrees counterclockwise from the right. */
      start: number;
      end: number;
    }
  | { type: 'pins'; prop: string; pins: readonly FieldPin[] }
  | { type: 'path'; prop: string; path: PathData; oneWay: boolean }
);

/** What a step lets be dragged on the picture besides its box, frame and mask, as its values have it. */
export function stepPlaces(
  step: ToolRequest,
  /** Where what is on its layer shows, 0–1 of the picture, for the copies made of it. */
  artwork?: () => Rect | null,
): StepPlace[] {
  const tool = getTool(step.toolId);
  const found = tool ? toolPlaces(tool) : null;
  if (!tool || !found) return [];
  const props = stepLayers(step)?.find(({ id }) => id === found.layerId)?.props;
  if (!props) return [];
  const path = (prop: string) => `${found.layerId}.${prop}`;
  const number = (prop: string) => Number(props[prop]);
  const at = ({ x, y }: { x: string; y: string }) => ({
    paths: [path(x), path(y)] as Across,
    x: number(x) / 100,
    y: number(y) / 100,
  });
  const read = (place: StagePlace): StepPlace | null => {
    const { label } = place;
    switch (place.type) {
      case 'point': {
        const { line } = place;
        return {
          type: 'point',
          label,
          ...at(place),
          within: !!place.within,
          line:
            typeof line === 'object'
              ? { x: number(line.x) / 100, y: number(line.y) / 100 }
              : line,
        };
      }
      case 'zone': {
        const { angle, sharp, fade, stretch } = place;
        return {
          type: 'zone',
          label,
          ...at(place),
          props: {
            angle: path(angle),
            sharp: path(sharp),
            fade: path(fade),
            ...(stretch ? { stretch: path(stretch) } : {}),
          },
          angle: number(angle),
          sharp: number(sharp),
          fade: number(fade),
          ...(stretch ? { stretch: number(stretch) } : {}),
        };
      }
      case 'way':
        return {
          type: 'way',
          label,
          props: { angle: path(place.angle), length: path(place.length) },
          angle: number(place.angle),
          length: number(place.length),
        };
      case 'turn':
        return {
          type: 'turn',
          label,
          ...at(place),
          prop: path(place.turn),
          turn: number(place.turn),
        };
      case 'axis':
        return {
          type: 'axis',
          label,
          ...at(place),
          prop: path(place.angle),
          angle: number(place.angle),
        };
      case 'spacing': {
        const box = artwork?.();
        if (!box) return null;
        return {
          type: 'spacing',
          label,
          box,
          ways: [
            ...(number(place.columns) > 1
              ? [
                  {
                    way: 'x' as const,
                    prop: path(place.across),
                    gap: number(place.across),
                  },
                ]
              : []),
            ...(number(place.rows) > 1
              ? [
                  {
                    way: 'y' as const,
                    prop: path(place.down),
                    gap: number(place.down),
                  },
                ]
              : []),
          ],
        };
      }
      case 'ends': {
        const line = props[place.line] as Line;
        const other = place.joined && (props[place.joined] as Line);
        const one = other && other.x1 === line.x1 && other.y1 === line.y1;
        const { beside } = place;
        return {
          type: 'ends',
          label,
          prop: path(place.line),
          line,
          ...(place.joined && other && one
            ? {
                joined: {
                  prop: path(place.joined),
                  line: other,
                  // The one that is told beside is the first of them.
                  first: !!beside,
                },
              }
            : {}),
          ...(beside
            ? {
                beside: {
                  prop: path(beside.prop),
                  label: beside.label,
                  now: number(beside.prop),
                  at: (image) => beside.at(props, image),
                  value: (image, at) => beside.value(props, image, at),
                },
              }
            : {}),
        };
      }
      case 'corners': {
        const box = props[place.box] as Placement;
        const setting =
          (set: (round: number) => Record<string, unknown>): Setting =>
          (value) =>
            Object.entries(set(value)).map(([prop, to]) => [path(prop), to]);
        return {
          type: 'corners',
          label,
          box,
          of: (image) => {
            const size = {
              width: box.width * image.width,
              height: box.height * image.height,
            };
            const corners = place.of(props, size).map((corner) => ({
              ...corner,
              all: setting(corner.all),
              alone: corner.alone && setting(corner.alone),
            }));
            return { size, corners };
          },
        };
      }
      case 'arc':
        return {
          type: 'arc',
          label,
          box: props[place.box] as Placement,
          props: { start: path(place.start), end: path(place.end) },
          start: number(place.start),
          end: number(place.end),
        };
      case 'pins':
        return {
          type: 'pins',
          label,
          prop: path(place.prop),
          pins: props[place.prop] as FieldPin[],
        };
      case 'path':
        return {
          type: 'path',
          label,
          prop: path(place.prop),
          path: props[place.prop] as PathData,
          oneWay: place.oneWay?.(props) ?? false,
        };
    }
  };
  return found.places
    .filter(({ visible }) => visible?.(props) ?? true)
    .flatMap((place) => read(place) ?? []);
}

/**
 * Form values as they go in, with a box added when they place anchored text
 * by hand (Position becomes Anywhere): the box starts where the text was, not
 * in the middle of the photo.
 */
export function freeWhereItWas(
  step: ToolRequest,
  values: FormValues,
  image: Size,
): FormValues {
  const tool = getTool(step.toolId);
  const handles = tool ? toolHandles(tool) : null;
  const anchor = handles?.anchor;
  if (!tool || !handles || !anchor) return values;
  const boxKey = boundKey(tool, handles.path);
  if (boxKey === undefined) return values;
  const before = materialize(tool, step);
  const after = materialize(tool, { ...step, values });
  if (
    readPath(before, anchor.path) === anchor.free ||
    readPath(after, anchor.path) !== anchor.free
  ) {
    return values;
  }
  const layer = before.find((l) => l.id === handles.layerId);
  const box = layer ? anchor.box(layer.props, image) : null;
  return box ? { ...values, [boxKey]: box } : values;
}
