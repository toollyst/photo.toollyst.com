import { cssRule, layerCss, layerKindOf, type Size } from '@photo/engine';

import type { PhotoDocument } from '../document';
import { layerName } from '../layers/layer-name';
import { groupSteps, isStepOn, onlyThingOn, ownStepOf, stepOf } from '../read';

/**
 * Layers `ids` (things, or layers of the list with all that is on them) as
 * CSS, a rule each by a class of its name, the upper last; '' when none of
 * them is a shape, a path or a text CSS can draw.
 */
export function cssOf(
  photo: PhotoDocument,
  ids: readonly string[],
  frame: Size,
): string {
  const steps = new Set(
    ids.flatMap((id) => {
      const step = stepOf(photo, id);
      if (step) return [step];
      return photo.groups[id] ? groupSteps(photo, id) : [];
    }),
  );
  const named = new Map<string, number>();
  return photo.steps
    .flatMap((step) => {
      const kind = layerKindOf(step.toolId);
      if (!steps.has(step) || !kind || !isStepOn(photo, step)) return [];
      const alone =
        !!step.groupId && onlyThingOn(photo, step.groupId)?.id === step.id;
      const on = alone ? ownStepOf(photo, step.groupId as string) : undefined;
      const css = layerCss(
        { kind, props: step.values },
        on ? on.values : null,
        frame,
      );
      if (!css) return [];
      const name = layerName(photo, step);
      const count = (named.get(name) ?? 0) + 1;
      named.set(name, count);
      return [cssRule(count > 1 ? `${name} ${count}` : name, css)];
    })
    .join('\n\n');
}
