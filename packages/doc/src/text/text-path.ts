import {
  getLayerSpec,
  materialize,
  type PathData,
  type Size,
  scaleAppearance,
  type TextOutline,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from '../document';
import { type Edit, mixValues, replaceStep, withoutSteps } from '../edit';
import { editStepProps } from '../edits';
import { placePath, turnedPlacement } from '../layers/place';
import { isStepLocked, PATH_TOOL, SHAPE_TOOL } from '../read';
import { outlineOf } from '../vector/paths';
import { withWraps } from './text-wrap';

/*
 * Text turned into shapes (Illustrator's Create Outlines): its letters as
 * one path layer that draws them the same, in their place. The letters'
 * outlines come from the font's files, which only the window (or the worker)
 * can load; this takes them (`TextOutline`, engine) and stays pure.
 */

/**
 * The props of a step that draws only text (a text layer, or a tool whose
 * one drawing layer is text), every one filled in. Null for anything else.
 */
export function textStepProps(
  photo: PhotoDocument,
  stepId: string,
): Record<string, unknown> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const tool = step ? getTool(step.toolId) : undefined;
  if (!step || !tool) return null;
  const drawing = withWraps(photo, step, materialize(tool, step)).filter(
    (layer) => getLayerSpec(layer.kind)?.role !== 'output',
  );
  return drawing.length === 1 && drawing[0].kind === 'text'
    ? drawing[0].props
    : null;
}

/**
 * Whether a layer can keep a path: always, however many subpaths and
 * points it has (RT-139: was 1000 and 16,000, below Illustrator's 32,000
 * a path). The one place a limit would go.
 */
export const pathFits = (_path: PathData) => true;

/**
 * Turns a text step into a path layer of its letters (Convert text to
 * shapes): `outline` is its outlines in `frame` (pixels of the picture the
 * layers draw on), from `textOutline`. The path is filled with the text's
 * color and outlined with its outline, in the text's place and turn, with
 * its appearance, opacity, blend and mask; a box behind the text becomes a rounded
 * rectangle under it. A shadow has no shape and is left out. One undo; the
 * result is the path's id. Null when the step is not text, or the letters
 * are more than a path holds.
 */
export function convertTextToPath(
  photo: PhotoDocument,
  stepId: string,
  outline: TextOutline,
  frame: Size,
): Edit<string> | null {
  const props = textStepProps(photo, stepId);
  const step = photo.steps.find((each) => each.id === stepId);
  const letters = outline.path.filter((subpath) => subpath.points.length > 1);
  if (!props || !step || !letters.length || !pathFits(letters)) return null;
  const short = Math.min(frame.width, frame.height);
  const stroked = props.outline !== 'transparent';
  // Text in more than one color: a path for each color's letters.
  const parts = (outline.parts ?? [{ path: letters, color: props.color }])
    .map((part) => ({
      ...part,
      path: part.path.filter((subpath) => subpath.points.length > 1),
    }))
    .filter((part) => part.path.length && pathFits(part.path));
  if (!parts.length) return null;
  const made: Step[] = parts.map((part) =>
    replaceStep(step, PATH_TOOL, {
      ...mixValues(props),
      ...placePath(part.path, frame, outline),
      fillStyle: 'solid',
      fill: part.color,
      fillRule: 'nonzero',
      strokeWidth: stroked
        ? Math.min(
            10,
            (((outline.px * Number(props.outlineWidth)) / 100) * 100) / short,
          )
        : 0,
      ...(stroked ? { stroke: props.outline } : {}),
      // Its live effects stay live on the path, in the same units.
      ...(Array.isArray(props.effects) && props.effects.length
        ? { effects: props.effects }
        : {}),
      // Its more fills and outlines, from % of the font size to % of the
      // shorter side; over the edge and one width, as text strokes them.
      appearance: scaleAppearance(props.appearance, outline.px / short).map(
        ({ align: _align, profile: _profile, widths: _widths, ...entry }) =>
          entry,
      ),
    }),
  );
  const path = made[made.length - 1];
  if (outline.backgroundPath && pathFits(outline.backgroundPath)) {
    // Bent with warped text: a path of its own under the letters.
    made.unshift(
      replaceStep(step, PATH_TOOL, {
        ...mixValues(props),
        ...placePath(outline.backgroundPath, frame, outline),
        fillStyle: 'solid',
        fill: props.background,
        fillRule: 'nonzero',
        strokeWidth: 0,
      }),
    );
  } else if (outline.background) {
    const { x, y, width, height, radius } = outline.background;
    const box = turnedPlacement({ x, y, width, height }, outline, frame);
    made.unshift(
      replaceStep(step, SHAPE_TOOL, {
        ...mixValues(props),
        shape: 'rect',
        placement: box.placement,
        fill: props.background,
        radius: Math.min(50, (radius / Math.min(width, height)) * 100),
      }),
    );
  }
  return {
    label: 'Convert text to shapes',
    steps: photo.steps.flatMap((each) => (each.id === stepId ? made : [each])),
    selection: { kind: 'step', stepId: path.id },
    result: path.id,
  };
}

/**
 * Sets text along a path (Illustrator's Type on a Path): the text takes
 * the path's or shape's outline and box and runs along its first part,
 * at its size; the path is used up, as Illustrator makes it the text's
 * own, unless it is to be kept. One undo; the result is the text's id. Null
 * when the one is not text, the other has no outline (a path or shape), or
 * the path is locked and would be used up. `takeTextOff` sets it in lines again.
 */
export function putTextOnPath(
  photo: PhotoDocument,
  textId: string,
  pathId: string,
  frame: Size,
  { keep = false }: { keep?: boolean } = {},
): Edit<string> | null {
  const path = photo.steps.find((each) => each.id === pathId);
  if (!textStepProps(photo, textId) || !path || textId === pathId) {
    return null;
  }
  if (!keep && isStepLocked(photo, path)) return null;
  const outline = outlineOf(path, frame);
  if (!outline?.path.some((subpath) => subpath.points.length > 1)) {
    return null;
  }
  const set = editStepProps(photo, textId, [
    ['layer.repeat', false],
    ['layer.position', 'free'],
    ['layer.placement', structuredClone(outline.box)],
    ['layer.path', structuredClone(outline.path)],
    ['layer.areaPath', []],
    ['layer.frames', []],
  ]);
  if (!set) return null;
  return {
    label: 'Put text on path',
    steps: keep
      ? set.steps
      : withoutSteps({ steps: set.steps, groups: photo.groups }, [pathId]),
    selection: { kind: 'step', stepId: textId },
    result: textId,
  };
}

/**
 * Text off its path, or out of its shape: in lines as wide as its box, its
 * letters as big as they were. Null for text in lines already.
 */
export function takeTextOff(
  photo: PhotoDocument,
  textId: string,
): Edit<string> | null {
  const props = textStepProps(photo, textId);
  const has = (key: string) =>
    Array.isArray(props?.[key]) && (props[key] as unknown[]).length > 0;
  if (!has('path') && !has('areaPath')) return null;
  const set = editStepProps(photo, textId, [
    ['layer.path', []],
    ['layer.areaPath', []],
    ['layer.fit', 'wrap'],
  ]);
  return (
    set && {
      label: 'Take text off',
      steps: set.steps,
      selection: photo.selection,
      result: textId,
    }
  );
}
