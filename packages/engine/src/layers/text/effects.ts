import { activeEffects } from '../../core/path/vector-effects';
import type { Size } from '../../core/types';
import { effectOutline } from '../live-effects';
import type { TextOutline } from './outline';

/*
 * Illustrator's Effect menu on type: text with live effects is drawn from
 * its letters' outlines, each color's letters through the effects (as a
 * shape's outline is), on the canvas and in vector files alike. The box
 * behind stays as it is; the text stays text to edit.
 */

/** Whether text asks for live effects. */
export const hasTextEffects = (props: Record<string, unknown>) =>
  props.repeat !== true && activeEffects(props.effects).length > 0;

/** The outline with the text's effects on its letters (on a picture `image` big). */
export function withTextEffects(
  outline: TextOutline,
  props: Record<string, unknown>,
  image: Size,
): TextOutline {
  if (!hasTextEffects(props)) return outline;
  const short = Math.min(image.width, image.height);
  const changed = (path: TextOutline['path']) =>
    effectOutline(props, path, short) ?? path;
  return {
    ...outline,
    path: changed(outline.path),
    ...(outline.parts
      ? {
          parts: outline.parts.map((part) => ({
            ...part,
            path: changed(part.path),
          })),
        }
      : {}),
  };
}
