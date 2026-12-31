import type { Placement, Size } from '@photo/engine';
import type { PhotoDocument } from '../document';
import { type Edit, withoutSteps } from '../edit';
import { editStepProps } from '../edits';
import { placedBox } from '../layers/align';
import { isStepLocked } from '../read';
import { outlineOf } from '../vector/paths';
import { textStepProps } from './text-path';

/*
 * Illustrator's area type and threaded text: text that wraps inside a
 * shape's outline, and text that runs on from its box into more boxes.
 * Both are the text's own values (`areaPath`, `frames`), so the text
 * stays one layer that can be edited, moved and undone as one.
 */

/**
 * Sets text inside a path's or shape's outline (Type › Area Type): it
 * takes the outline and its box and wraps its lines inside, at its size;
 * the shape is used up, as Illustrator makes it the text's own, unless it is
 * to be kept. One undo; the result is the text's id. Null when the one is
 * not text, the other has no outline, or is locked and would be used up.
 */
export function putTextInShape(
  photo: PhotoDocument,
  textId: string,
  shapeId: string,
  frame: Size,
  { keep = false }: { keep?: boolean } = {},
): Edit<string> | null {
  const shape = photo.steps.find((each) => each.id === shapeId);
  if (!textStepProps(photo, textId) || !shape || textId === shapeId) {
    return null;
  }
  if (!keep && isStepLocked(photo, shape)) return null;
  const outline = outlineOf(shape, frame);
  const area = outline?.path.filter((subpath) => subpath.points.length > 2);
  if (!outline || !area?.length) return null;
  const set = editStepProps(photo, textId, [
    ['layer.repeat', false],
    ['layer.position', 'free'],
    ['layer.fit', 'wrap'],
    ['layer.path', []],
    ['layer.placement', structuredClone(outline.box)],
    [
      'layer.areaPath',
      structuredClone(area.map((subpath) => ({ ...subpath, closed: true }))),
    ],
  ]);
  if (!set) return null;
  return {
    label: 'Put text in shape',
    steps: keep
      ? set.steps
      : withoutSteps({ steps: set.steps, groups: photo.groups }, [shapeId]),
    selection: { kind: 'step', stepId: textId },
    result: textId,
  };
}

/**
 * Threads text into another box (Type › Threaded Text › Create): the box
 * of `intoId` (text, a shape, an image …) becomes the next frame the text
 * runs on into, and that layer is used up; a text's own words join the end
 * of the story, as Illustrator merges them. One undo; the result is the
 * text's id. Null when the one is not text, the other has no box, is
 * locked, or the text has as many frames as it can hold.
 */
export function threadText(
  photo: PhotoDocument,
  textId: string,
  intoId: string,
): Edit<string> | null {
  const props = textStepProps(photo, textId);
  const into = photo.steps.find((each) => each.id === intoId);
  if (!props || !into || textId === intoId || isStepLocked(photo, into)) {
    return null;
  }
  const box = placedBox(into)?.box;
  const frames = Array.isArray(props.frames)
    ? (props.frames as Placement[])
    : [];
  if (!box) return null;
  const words = textStepProps(photo, intoId)?.text;
  const story = String(props.text ?? '');
  const set = editStepProps(photo, textId, [
    ['layer.repeat', false],
    ['layer.position', 'free'],
    ['layer.fit', 'wrap'],
    ['layer.path', []],
    ['layer.frames', [...frames, structuredClone(box)]],
    ...(typeof words === 'string' && words.trim()
      ? ([['layer.text', `${story}\n${words}`]] as [string, unknown][])
      : []),
  ]);
  if (!set) return null;
  return {
    label: 'Thread text',
    steps: withoutSteps({ steps: set.steps, groups: photo.groups }, [intoId]),
    selection: { kind: 'step', stepId: textId },
    result: textId,
  };
}

/**
 * Takes a frame out of threaded text (Release Selected Frame), its lines
 * flowing on into the next; every frame when `frame` is left out. Null
 * when there is no such frame.
 */
export function unthreadText(
  photo: PhotoDocument,
  textId: string,
  frame?: number,
): Edit | null {
  const props = textStepProps(photo, textId);
  const frames = Array.isArray(props?.frames)
    ? (props.frames as Placement[])
    : [];
  if (!frames.length || (frame !== undefined && !frames[frame])) return null;
  const set = editStepProps(photo, textId, [
    [
      'layer.frames',
      frame === undefined ? [] : frames.filter((_, k) => k !== frame),
    ],
  ]);
  return set ? { ...set, label: 'Release text frame' } : null;
}

/** The boxes text flows through: its own first, then those it runs on into; none for text that isn't in lines in a box. */
export function textBoxes(photo: PhotoDocument, textId: string): Placement[] {
  const props = textStepProps(photo, textId);
  if (props?.position !== 'free' || props.fit !== 'wrap') return [];
  if (props.repeat === true) return [];
  if (Array.isArray(props.path) && props.path.length) return [];
  return [
    props.placement as Placement,
    ...((props.frames as Placement[] | undefined) ?? []),
  ];
}

/** Text with these boxes, the first its own. */
function withBoxes(
  photo: PhotoDocument,
  textId: string,
  [own, ...frames]: Placement[],
  label: string,
): Edit | null {
  const set = editStepProps(photo, textId, [
    ['layer.placement', own],
    ['layer.frames', frames],
  ]);
  return set ? { ...set, label } : null;
}

/**
 * The box of text about to run on, no further down than the photo: one typed
 * in grows with its lines, past the photo's edge too, and lines there would
 * never go on elsewhere.
 */
export const boxOnPhoto = (box: Placement): Placement =>
  !box.rotation && box.y >= 0 && box.y < 1 && box.y + box.height > 1
    ? { ...box, height: 1 - box.y }
    : box;

/** One more box the text runs on into, where a hand drew it. Null for text that has no box. */
export function addTextBox(
  photo: PhotoDocument,
  textId: string,
  box: Placement,
): Edit | null {
  const boxes = textBoxes(photo, textId);
  if (!boxes.length) return null;
  const now = boxes.length > 1 ? boxes : [boxOnPhoto(boxes[0])];
  return withBoxes(photo, textId, [...now, box], 'Thread text');
}

/** One of a text's boxes somewhere else, or another size: `index` as `textBoxes` has them. */
export function setTextBox(
  photo: PhotoDocument,
  textId: string,
  index: number,
  box: Placement,
): Edit | null {
  const boxes = textBoxes(photo, textId);
  return boxes[index]
    ? withBoxes(photo, textId, boxes.with(index, box), 'Text box')
    : null;
}

/** A text without one of its boxes, its lines running on through the others. Null for its last. */
export function removeTextBox(
  photo: PhotoDocument,
  textId: string,
  index: number,
): Edit | null {
  const boxes = textBoxes(photo, textId);
  if (boxes.length < 2 || !boxes[index]) return null;
  const left = withBoxes(
    photo,
    textId,
    boxes.toSpliced(index, 1),
    'Release text frame',
  );
  // The shape its first box had goes with it.
  const area = textStepProps(photo, textId)?.areaPath;
  if (!left || index !== 0 || !(area as unknown[] | undefined)?.length) {
    return left;
  }
  const plain = editStepProps({ ...photo, steps: left.steps }, textId, [
    ['layer.areaPath', []],
  ]);
  return plain && { ...left, steps: plain.steps };
}

/** Illustrator's Area Type Options, as `setAreaTypeOptions` sets them. */
export type AreaTypeOptions = {
  columns?: number;
  rows?: number;
  /** Between columns and rows, % of the font size. */
  gutter?: number;
  /** In from the box's edges, % of the font size. */
  inset?: number;
  /** Down each column first, or across each row. */
  flow?: 'columns' | 'rows';
  /** Where the lines sit in each box, or spread to fill it. */
  align?: 'top' | 'center' | 'bottom' | 'justify';
  /** How far below each box's top its first baseline sits. */
  baseline?:
    | 'ascent'
    | 'cap-height'
    | 'leading'
    | 'x-height'
    | 'em-box'
    | 'fixed';
  /** The first baseline at least this far down, % of the font size. */
  baselineMin?: number;
};

const AREA_KEYS = {
  columns: 'areaColumns',
  rows: 'areaRows',
  gutter: 'areaGutter',
  inset: 'areaInset',
  flow: 'areaFlow',
  align: 'areaAlign',
  baseline: 'areaBaseline',
  baselineMin: 'areaBaselineMin',
} as const;

/**
 * Sets area type's rows and columns, gutter, inset spacing, text flow,
 * first baseline and align (Type › Area Type Options): the text's box cut
 * into cells its lines run through, set from each one's top, middle or
 * bottom. One undo. Null when the text is not area type (wrapped in a
 * box it is placed in) or nothing changes.
 */
export function setAreaTypeOptions(
  photo: PhotoDocument,
  textId: string,
  options: AreaTypeOptions,
): Edit | null {
  const props = textStepProps(photo, textId);
  if (props?.position !== 'free' || props.fit !== 'wrap') {
    return null;
  }
  const changes = (Object.keys(AREA_KEYS) as (keyof AreaTypeOptions)[]).flatMap(
    (key): [string, unknown][] =>
      options[key] === undefined || options[key] === props[AREA_KEYS[key]]
        ? []
        : [[`layer.${AREA_KEYS[key]}`, options[key]]],
  );
  if (!changes.length) return null;
  const set = editStepProps(photo, textId, changes);
  return set ? { ...set, label: 'Area type options' } : null;
}
