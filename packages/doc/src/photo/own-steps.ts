import type { PhotoDocument, Step } from '../document';
import { stepLayers } from '../step-layers';
import { stepZone } from '../zone';

/*
 * Which of a photo's steps are its own settings, and which of those its
 * Black & white leaves with nothing to do. Under everything that reads a
 * document (`read.ts`); where a new one goes, and what holds them, is
 * `own.ts`.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

export const GRAY_TOOL = 'layer:black-white';
export const MIXER_TOOL = 'layer:mixer';
export const POINT_COLOR_TOOL = 'layer:point-color';

/** Kinds the photo has as many of its own of as there are: a Point color is one color. */
const MANY: ReadonlySet<string> = new Set([POINT_COLOR_TOOL]);

/** Whether every step of a kind among the photo's own is its own, not the first alone. */
export const hasMany = (toolId: string) => MANY.has(toolId);

/** A step's mask, when it has one. */
export const maskOf = (step: Pick<Step, 'values'>): string | null => {
  const mask = step.values.mask;
  return typeof mask === 'string' && mask !== 'none' ? mask : null;
};

/**
 * Where the photo's own steps end: at its first layer (board), else at its
 * export's. Read from the bottom up to there, so what is over it, however
 * much, costs nothing.
 */
export function ownEnd({ steps, groups }: Steps): number {
  const end = steps.findIndex(
    (step) =>
      (step.groupId && groups[step.groupId]?.board) ||
      stepZone(step) === 'export',
  );
  return end < 0 ? steps.length : end;
}

/** The photo's own steps, those with a mask and further ones of a kind with them. */
export const ownSteps = (photo: Steps): Step[] =>
  photo.steps.slice(0, ownEnd(photo)).filter((step) => !step.groupId);

/** The photo's own step of a tool: the values people set for the photo as a whole. */
export const ownStep = (photo: Steps, toolId: string): Step | undefined =>
  ownSteps(photo).find((step) => step.toolId === toolId && !maskOf(step));

/** All of the photo's own steps of a tool: the one, or as many colors as were picked. */
export const ownStepsOf = (photo: Steps, toolId: string): Step[] => {
  const all = ownSteps(photo).filter(
    (step) => step.toolId === toolId && !maskOf(step),
  );
  return hasMany(toolId) ? all : all.slice(0, 1);
};

/** The photo's own step of every tool it has one of, read once: for a screen with many of their values. */
export function ownStepsByTool(photo: Steps): Map<string, Step> {
  const found = new Map<string, Step>();
  for (const step of ownSteps(photo)) {
    if (!found.has(step.toolId) && !maskOf(step)) found.set(step.toolId, step);
  }
  return found;
}

/**
 * The photo's own Black & white, while it leaves no color over it: shown,
 * at full opacity and mixed as it is.
 */
export function grayStep(photo: Steps): Step | undefined {
  const step = ownStep(photo, GRAY_TOOL);
  if (!step?.enabled) return undefined;
  const props = stepLayers(step)?.[0].props;
  return props?.opacity === 100 && props.blend === 'source-over'
    ? step
    : undefined;
}

/** Whether a step is of the kinds a gray over them puts out (`isGrayedOut`). */
export const canGrayOut = ({ toolId }: Step): boolean =>
  toolId === MIXER_TOOL || toolId === POINT_COLOR_TOOL;

/**
 * Whether a step is one of the photo's own colors (the Color mixer, a Point
 * color) over its own Black & white, which left it none: it isn't drawn,
 * though it isn't hidden, so what was set in color says nothing in the gray
 * and is there again in color. One under it is drawn: it can be what the
 * gray is made from.
 */
export function isGrayedOut(photo: Steps, step: Step): boolean {
  if (!canGrayOut(step) || step.groupId || maskOf(step)) return false;
  const { toolId } = step;
  const gray = grayStep(photo);
  if (!gray || !ownStepsOf(photo, toolId).some(({ id }) => id === step.id)) {
    return false;
  }
  const at = (id: string) => photo.steps.findIndex((each) => each.id === id);
  return at(step.id) > at(gray.id);
}
