import { stepLayers } from '@photo/doc';
import {
  boundKey,
  type FormValues,
  isFieldVisible,
  layerIs,
  materialize,
  type Placement,
  parseAspect,
  type Rect,
  readPath,
  type Size,
  type ToolRequest,
  toolHandles,
  toolPoints,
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
  return {
    type: handles.type,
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

/** A place a step holds in two of its props, dragged on the picture. */
export type StepPoint = {
  /** Its two props' paths, across then down: which point it is, too. */
  paths: [x: string, y: string];
  /** Where it is, 0–1 of the picture. */
  x: number;
  y: number;
  /** What is there, in English. */
  label: string;
  /** A line from there to it, or an arrow from it to the picture's middle. */
  line?: { x: number; y: number } | 'to-middle';
};

/** The places a step lets be dragged on the picture, as its values have them. */
export function stepPoints(step: ToolRequest): StepPoint[] {
  const tool = getTool(step.toolId);
  const handles = tool ? toolPoints(tool) : null;
  if (!tool || !handles) return [];
  const props = stepLayers(step)?.find(
    ({ id }) => id === handles.layerId,
  )?.props;
  if (!props) return [];
  const share = (prop: string) => Number(props[prop]) / 100;
  return handles.points
    .filter(({ visible }) => visible?.(props) ?? true)
    .map(({ x, y, label, line }) => ({
      paths: [`${handles.layerId}.${x}`, `${handles.layerId}.${y}`],
      x: share(x),
      y: share(y),
      label,
      line:
        typeof line === 'object'
          ? { x: share(line.x), y: share(line.y) }
          : line,
    }));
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
