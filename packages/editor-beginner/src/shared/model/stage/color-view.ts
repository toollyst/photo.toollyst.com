import {
  GRADING_TOOL,
  GRAY_TOOL,
  isGrayedOut,
  MIXER_TOOL,
  ownIndex,
  ownStep,
  ownStepsOf,
  POINT_COLOR_TOOL,
  type Step,
} from '@photo/doc';
import {
  heldTool,
  type Photo,
  putDown,
  takeTool,
  useHeldTool,
  useTools,
} from '@photo/editor';
import type { BandShare, ReachView } from '@photo/engine';
import { create } from 'zustand';
import { ownLayer, selectedLayer } from '../layer-values';
import { DROPPER } from '../tools/dropper';
import { useValuePress } from '../value-press';

/*
 * What the column shows of the photo's color: which of the mixer's colors,
 * of the colors picked, of the ranges graded. The screen's, not the
 * photo's: never saved and never an edit.
 */

export { GRADING_TOOL, GRAY_TOOL, MIXER_TOOL, POINT_COLOR_TOOL };

/** Dragging a color on the photo, and picking one: the tools' ids. Their buttons are with the values. */
export const COLOR_PULL = 'color-pull';
export const POINT_PICK = 'point-pick';

export type Band = BandShare['id'];
/** What of a color the mixer moves. */
export const PULLS = ['Hue', 'Saturation', 'Luminance'] as const;
export type Pull = (typeof PULLS)[number];
export const GRADES = ['shadows', 'midtones', 'highlights', 'global'] as const;
export type GradeRange = (typeof GRADES)[number];

/** What "where it reaches" was turned on for: a layer selected (its step), or the photo's own. */
type Reach = { photoId: string; tool: string; step: string | null };

export const useColorView = create<{
  /** The mixer's color shown. */
  band: Band;
  /** What a drag on the photo changes. */
  pull: Pull;
  /** The values a drag on the photo is moving, lit together. */
  moving: readonly string[];
  /** The picked color shown; the last of the photo's when it isn't one of them. */
  point: string | null;
  /** The picked color the dropper is in hand to pick again. */
  again: string | null;
  grade: GradeRange;
  reach: Reach | null;
}>(() => ({
  band: 'red',
  pull: 'Saturation',
  moving: [],
  point: null,
  again: null,
  grade: 'shadows',
  reach: null,
}));

/** The one of the photo's picked colors that is shown. */
export const shownPoint = (
  points: readonly Step[],
  point: string | null,
): Step | undefined => points.find(({ id }) => id === point) ?? points.at(-1);

/** Takes the dropper for a new color, or with a picked color's id to pick that again; the same again puts it down. */
export function togglePointPick(photoId: string, again: string | null) {
  const same =
    heldTool(photoId) === POINT_PICK && useColorView.getState().again === again;
  putDown(photoId);
  if (same) return;
  useColorView.setState({ again });
  takeTool(photoId, POINT_PICK);
}

/** Whether a new color picked on the photo would be over its own Black & white, which leaves it none. */
export const isPickGrayed = (photo: Photo): boolean => {
  const at = ownIndex(photo, POINT_COLOR_TOOL);
  const id = 'picked';
  const picked = { id, toolId: POINT_COLOR_TOOL, values: {}, enabled: true };
  return isGrayedOut(
    { ...photo, steps: photo.steps.toSpliced(at, 0, picked) },
    picked,
  );
};

/** Whether the photo's own profile leaves it no color: all of Monochrome, or more. */
export function isColorlessProfile(
  photo: Pick<Photo, 'steps' | 'groups'>,
): boolean {
  const adjust = ownStep(photo, 'layer:adjust');
  return (
    !!adjust?.enabled &&
    adjust.values.profile === 'monochrome' &&
    Number(adjust.values.profileAmount ?? 100) >= 100
  );
}

/**
 * Where the color shown reaches, while that is to be seen: in the picture
 * that comes into its layer. It is lifted while any value is dragged, but
 * the reach itself, so what is dragged is seen; and under a dropper, which
 * needs every color.
 */
export function useReachView(
  photo: Photo,
): { step: string; view: ReachView } | null {
  const { reach, band, point } = useColorView();
  const following = useTools((s) => s.following);
  const pressed = useValuePress((s) => s.on);
  const held = useHeldTool(photo.id);
  if (reach?.photoId !== photo.id) return null;
  if (following || pressed === 'other') return null;
  if (held === DROPPER || held === POINT_PICK) return null;
  const selected = photo.steps.find(({ id }) => id === reach.step);
  if (reach.step && !selected) return null;
  if (reach.tool === MIXER_TOOL) {
    const layer = selected
      ? selectedLayer(photo, selected)
      : ownLayer(photo, MIXER_TOOL);
    return { step: layer.into, view: { reach: 'band', band } };
  }
  const color =
    selected ?? shownPoint(ownStepsOf(photo, POINT_COLOR_TOOL), point);
  if (!color) return null;
  const { into, values } = selectedLayer(photo, color);
  return {
    step: into,
    view: {
      reach: 'point',
      color: String(values.color),
      range: Number(values.range),
    },
  };
}
