import { editStroke } from '@photo/editor';
import type { CloneTransform, RubMode, Stroke } from '@photo/engine';
import type { Brushing } from '../../../shared/lib/stage/hand-stroke';
import { isStraight } from '../lib/turned';
import type { PickedStroke } from './marks';

/*
 * A stroke that is on the photo painted another way: softer, weaker, wider,
 * what it copies larger or turned. Each goes on as one undo while a slider
 * does.
 */

/** How a stroke was painted, as the brush's lines say it: one that rubs is as strong as it rubs. */
export const brushingOf = ({
  soft,
  cover,
  brush,
  rub,
  strength,
}: Stroke): Brushing => ({
  soft: soft ?? 0,
  cover: rub ? (strength ?? 50) : (cover ?? 100),
  flow: brush?.flow ?? 100,
});

/** The stroke painted so, told as the brush itself would have (`strokeOf`). */
export function withBrushing(stroke: Stroke, set: Partial<Brushing>): Stroke {
  const { soft: _, cover: _cover, brush, ...rest } = stroke;
  const { soft, cover, flow } = { ...brushingOf(stroke), ...set };
  const { flow: _flow, ...tip } = brush ?? {};
  const now = { ...tip, ...(flow < 100 ? { flow } : {}) };
  return {
    ...rest,
    ...(soft ? { soft } : {}),
    ...(stroke.rub ? { strength: cover } : cover < 100 ? { cover } : {}),
    ...(Object.keys(now).length ? { brush: now } : {}),
  };
}

/** `what`: a slider changes that, all it goes through one undo; null: one of its own. */
const change = (
  photoId: string,
  { on }: PickedStroke,
  what: string | null,
  how: (stroke: Stroke) => Stroke,
) =>
  editStroke(photoId, on, how, {
    label: 'Change stroke',
    ...(what === null
      ? {}
      : { key: `stroke ${what} ${on.stepId} ${on.index}` }),
  });

export const setStrokeBrushing = (
  photoId: string,
  picked: PickedStroke,
  set: Partial<Brushing>,
) =>
  change(photoId, picked, Object.keys(set).join(' '), (stroke) =>
    withBrushing(stroke, set),
  );

/** `size` in % of the photo's shorter side. */
export const setStrokeSize = (
  photoId: string,
  picked: PickedStroke,
  size: number,
) => change(photoId, picked, 'size', (stroke) => ({ ...stroke, size }));

export const setStrokeTone = (
  photoId: string,
  picked: PickedStroke,
  tone: Partial<Pick<Stroke, 'tone' | 'range'>>,
) =>
  change(photoId, picked, null, (stroke) => ({
    ...stroke,
    ...tone,
  }));

export const setStrokeRub = (
  photoId: string,
  picked: PickedStroke,
  rub: RubMode,
) =>
  change(photoId, picked, null, ({ color, ...stroke }) => ({
    ...stroke,
    rub,
    ...(color && rub === 'smudge' ? { color } : {}),
  }));

/** The color on the finger as the stroke began; null: what was under it. */
export const setStrokeInk = (
  photoId: string,
  picked: PickedStroke,
  color: string | null,
) =>
  change(photoId, picked, color && 'color', ({ color: _, ...stroke }) => ({
    ...stroke,
    ...(color ? { color } : {}),
  }));

export const turnStroke = (
  photoId: string,
  picked: PickedStroke,
  turn: CloneTransform,
  slides?: string,
) =>
  change(
    photoId,
    picked,
    slides ? `turn ${slides}` : null,
    ({ fromTransform: _, ...stroke }) => ({
      ...stroke,
      ...(isStraight(turn) ? {} : { fromTransform: turn }),
    }),
  );
