import {
  type BlendIf,
  blendIfOf,
  isStyled,
  type LayerStyle,
  layerKindOf,
  layerStyle,
  STYLE_OFF,
} from '@photo/engine';

import { type BakePlan, drawsOnTop } from './bake';
import type { PhotoDocument, Step } from './document';
import { toolName } from './edit';
import { aloneJobs, jobOf } from './jobs';
import { BOARD_TOOL, isStepOn, stepRows, zoneSpans } from './read';

/*
 * A photo as a Photoshop file (F4a): what the render worker draws for each
 * of its layers, as bakes (`renderEngine.bake`: drawn on a clear picture,
 * cut to what was drawn). At the bottom the picture under every layer (the
 * photo after its crops and resizes), then a layer of the file for each
 * layer here: a board or a layer of its own drawn alone with its masks and
 * clips, its opacity, blend, visibility and layer style kept apart as the
 * file's (the style as layer effects, `psd-style.ts`). What
 * changes everything under it (an adjustment, a recipe) has no pixels of
 * its own: it goes in as the picture up to it, so the file looks the same.
 * And the whole picture once more, as the file's composite.
 */

/** One layer of the file: how to draw it, and how it mixes. */
export type PsdExportLayer = {
  name: string;
  /** 0–100. */
  opacity: number;
  /** The engine's blend mode (`blendToPsd` names Photoshop's). */
  blend: string;
  hidden: boolean;
  /** Its layer style, for the file's layer effects (`styleToPsd`). */
  style?: LayerStyle;
  /** Its Blend If, for the file's blending ranges (`blendIfToPsd`). */
  blendIf?: BlendIf;
  plan: BakePlan;
};

export type PsdExportPlan = {
  /** Bottom first: the picture under every layer, then each layer. */
  layers: PsdExportLayer[];
  /** Everything drawn together. */
  composite: BakePlan;
};

/** How a layer mixes, as its values hold it. */
const mixOf = (step: Step) => ({
  opacity: typeof step.values.opacity === 'number' ? step.values.opacity : 100,
  blend:
    typeof step.values.blend === 'string' ? step.values.blend : 'source-over',
});

/**
 * The photo with `step` drawn at full strength and plain: how it mixes
 * and its style go in the file, for Photoshop to apply once.
 */
const plain = (photo: PhotoDocument, step: Step): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((each) =>
    each.id === step.id
      ? {
          ...each,
          values: {
            ...each.values,
            opacity: 100,
            blend: 'source-over',
            // A pattern overlay stays in the pixels: the file has no
            // pattern to name, and it changes no shape the rest follow.
            ...(isStyled(each.values)
              ? { ...STYLE_OFF, stylePattern: each.values.stylePattern }
              : {}),
            styleBlendIf: false,
          },
        }
      : each,
  ),
});

/** A layer's style as the file's effects: all but the pattern overlay, drawn in. */
function fileStyle(values: Record<string, unknown>): LayerStyle | null {
  const style = layerStyle(values);
  if (!style) return null;
  const { patternOverlay: _drawn, ...rest } = style;
  return Object.keys(rest).length ? rest : null;
}

/** What the render worker draws for each layer of a Photoshop file of the photo. */
export function psdExportPlan(photo: PhotoDocument): PsdExportPlan {
  const under = (end: number) =>
    photo.steps.slice(0, end).map((step) => jobOf(photo, step));
  /** The picture with every step before `end`. */
  const upTo = (end: number): BakePlan => ({
    under: under(end),
    draw: [],
    clear: false,
  });
  const [start, end] = zoneSpans(photo).layer;
  const layers: PsdExportLayer[] = [
    {
      name: 'Background',
      opacity: 100,
      blend: 'source-over',
      hidden: false,
      plan: upTo(start),
    },
  ];
  /**
   * A layer of the file drawing `id` alone. `own` is the step holding how
   * it mixes (a board's own step, a manual layer) when `mixes`; a tool's
   * layers keep how they mix in their pixels.
   */
  const alone = (
    id: string,
    own: Step,
    name: string,
    at: number,
    mixes: boolean,
  ) => {
    const style = mixes ? fileStyle(own.values) : null;
    const blendIf = mixes ? blendIfOf(own.values) : null;
    layers.push({
      name,
      ...(mixes ? mixOf(own) : { opacity: 100, blend: 'source-over' }),
      hidden: !isStepOn(photo, own),
      ...(style ? { style } : {}),
      ...(blendIf ? { blendIf } : {}),
      plan: {
        under: under(at),
        draw: aloneJobs(mixes ? plain(photo, own) : photo, id),
        clear: true,
      },
    });
  };
  for (const row of stepRows(photo, start, end)) {
    if (row.kind === 'group') {
      const { group } = row;
      const own = photo.steps.find(
        (step) => step.groupId === group.id && step.toolId === BOARD_TOOL,
      );
      if (group.board && !group.adjusts && own) {
        alone(group.id, own, group.name, row.start, true);
      } else if (group.enabled) {
        layers.push({
          name: group.name,
          opacity: 100,
          blend: 'source-over',
          hidden: false,
          plan: upTo(row.end + 1),
        });
      }
      continue;
    }
    const { step } = row;
    const name = toolName(step.toolId);
    if (drawsOnTop(step)) {
      alone(step.id, step, name, row.index, !!layerKindOf(step.toolId));
    } else if (isStepOn(photo, step)) {
      layers.push({
        name,
        opacity: 100,
        blend: 'source-over',
        hidden: false,
        plan: upTo(row.index + 1),
      });
    }
  }
  return { layers, composite: upTo(end) };
}
