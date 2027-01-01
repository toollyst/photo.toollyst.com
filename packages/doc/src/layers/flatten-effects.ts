import {
  type EffectPart,
  knockoutOf,
  type StepJob,
  type StyleEffect,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step, StepGroup } from '../document';
import { toolStep } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { aloneJobs, jobOf } from '../jobs';
import {
  BOARD_TOOL,
  groupSteps,
  inGroup,
  isStepOn,
  ownStepOf,
  parentOf,
  stepIndex,
  stepOf,
} from '../read';
import { type Baked, type BakePlan, bitmapStep } from '../retouch/bake';
import { NORMAL } from './laid-blend';
import { layerEffects } from './layer-effects';
import { isLayerLocked } from './layer-list';
import { isThingStep } from './thing-step';

/*
 * What a layer's effects and masks draw made pixels: into the layer's own
 * (Photoshop's Flatten All Layer Effects, Flatten All Masks), or each
 * effect on a layer of its own (Layer Style › Create Layers). The picture
 * stays as it was.
 */

export type FlattenPart = 'effects' | 'masks';

type Values = Step['values'];

/** A layer's values at full strength: how it mixes is the layer's, not its pixels'. */
const strong = (values: Values): Values => ({
  ...values,
  opacity: 100,
  blend: NORMAL,
  styleInside: false,
});

const without = (values: Values, ...starts: string[]): Values =>
  Object.fromEntries(
    Object.entries(values).filter(
      ([key]) => !starts.some((start) => key.startsWith(start)),
    ),
  );

/** What draws layer `id` (a layer, or a thing) alone, its own values as `own` makes them. */
function planOf(
  photo: PhotoDocument,
  id: string,
  own: (values: Values) => Values,
): BakePlan {
  const holder = ownStepOf(photo, id) ?? stepOf(photo, id);
  const group = photo.groups[id];
  const as = {
    steps: photo.steps.map((step) =>
      step === holder ? { ...step, values: own(step.values) } : step,
    ),
    // Alone it mixes with nothing.
    groups: group
      ? { ...photo.groups, [id]: { ...group, passThrough: undefined } }
      : photo.groups,
  } as Pick<PhotoDocument, 'steps' | 'groups'>;
  const first = group ? groupSteps(photo, id)[0] : holder;
  const at = first ? stepIndex(photo, first.id) : 0;
  return {
    under: photo.steps.slice(0, at).map((step) => jobOf(photo, step)),
    draw: aloneJobs(as, id),
    clear: true,
  };
}

/**
 * What a layer's effects mix with, when one of them mixes other than
 * normally: what is under it on the layer it is on, or all that is under it
 * in the photo (none). Undefined when none does.
 */
function mixedOver(photo: PhotoDocument, id: string): StepJob[] | undefined {
  const mixes = ownStepOf(photo, id)?.values.blend ?? NORMAL;
  const blends = (layerEffects(photo, id)?.list ?? []).some(
    ({ hidden, values }) =>
      !hidden &&
      Object.entries(values).some(
        ([key, value]) => key.endsWith('Blend') && value !== NORMAL,
      ),
  );
  // One that mixes as a whole has its effects mix with it alone.
  if (!blends || mixes !== NORMAL) return undefined;
  let on = parentOf(photo.groups, id);
  while (on && photo.groups[on]?.passThrough) on = parentOf(photo.groups, on);
  if (!on) return [];
  const first = groupSteps(photo, id)[0];
  const under = groupSteps(photo, on);
  const jobs = under
    .slice(0, first ? under.indexOf(first) : 0)
    .filter((step) => step.groupId !== on || step.toolId !== BOARD_TOOL)
    .map((step) => jobOf(photo, step, new Set([on]), on));
  return jobs.length ? jobs : undefined;
}

/** The layers with effects, or masks, that can be made pixels: those that show, and aren't locked. `ids`: of these alone. */
export function flattened(
  photo: PhotoDocument,
  part: FlattenPart,
  ids?: readonly string[],
): string[] {
  const asked = ids && new Set(ids);
  const masked = ({ values }: Step) => (values.mask ?? 'none') !== 'none';
  const all = photo.steps.flatMap((step) => {
    if (!isStepOn(photo, step)) return [];
    if (step.toolId !== BOARD_TOOL) {
      return part === 'masks' && isThingStep(step) && masked(step)
        ? [step.id]
        : [];
    }
    const id = step.groupId;
    const group = id ? photo.groups[id] : undefined;
    if (!id || !group?.board || group.adjusts) return [];
    const has =
      part === 'masks'
        ? masked(step)
        : !!layerEffects(photo, id)?.list.some(({ hidden }) => !hidden) &&
          step.values.styleHidden !== true &&
          // What one cuts away is what is on it, not its effects.
          !knockoutOf(step.values);
    const draws = groupSteps(photo, id).some(isThingStep);
    return has && draws ? [id] : [];
  });
  return all.filter((id) => {
    if (isLayerLocked(photo, id)) return false;
    if (!asked) {
      // One on a layer that is made pixels goes with it.
      return !all.some(
        (other) =>
          other !== id &&
          !!photo.groups[other] &&
          inGroup(
            photo,
            stepOf(photo, id) ?? { groupId: parentOf(photo.groups, id) },
            other,
          ),
      );
    }
    const step = stepOf(photo, id);
    return asked.has(id) || (!!step?.groupId && asked.has(step.groupId));
  });
}

/** A layer's pixels in place of what is on it; what they have drawn already taken off it. */
function madePixels(
  photo: PhotoDocument,
  id: string,
  part: FlattenPart,
  baked: Baked,
): Pick<PhotoDocument, 'steps'> {
  const thing = stepOf(photo, id);
  if (thing && !photo.groups[id]) {
    const { opacity, blend } = thing.values;
    const made = bitmapStep(baked, thing.groupId, {
      ...(opacity === undefined ? {} : { opacity }),
      ...(blend === undefined ? {} : { blend }),
    });
    // By the same id: what is clipped by it stays so.
    return {
      steps: photo.steps.map((step) =>
        step === thing && made ? { ...made, id: thing.id } : step,
      ),
    };
  }
  const pixels = bitmapStep(baked, id);
  const contents = new Set(
    groupSteps(photo, id).filter((step) => step !== ownStepOf(photo, id)),
  );
  const last = [...contents].at(-1);
  return {
    steps: photo.steps.flatMap((step) => {
      if (step === last && pixels) return [pixels];
      if (contents.has(step)) return [];
      if (step !== ownStepOf(photo, id)) return [step];
      // They are drawn where the layer had moved them, and as it masked them.
      const { placement: _box, source: _part, ...rest } = step.values;
      const { links: _links, ...bare } = step;
      const values = without(rest, 'mask');
      if (part === 'masks') return [{ ...step, values }];
      // Blend If is how it mixes, not what is on it.
      return [
        {
          ...bare,
          values: {
            ...without(values, 'style'),
            ...(rest.styleInside ? { styleInside: true } : {}),
            ...Object.fromEntries(
              Object.entries(rest).filter(([key]) =>
                key.startsWith('styleBlendIf'),
              ),
            ),
          },
        },
      ];
    }),
  };
}

/** The effects, or the masks, of layers made their own pixels; one undo. The result is the layers. */
export async function flattenFlow(
  photo: PhotoDocument,
  part: FlattenPart,
  ports: Pick<PhotoPorts, 'bake'>,
  ids?: readonly string[],
): Promise<Flow<string[]>> {
  const layers = flattened(photo, part, ids);
  if (!layers.length) return { problem: 'nothing' };
  const made = new Map<string, Baked>();
  for (const id of layers) {
    const plan = planOf(photo, id, (values) =>
      strong(
        part === 'masks'
          ? without(values, 'style')
          : without(values, 'styleBlendIf'),
      ),
    );
    const over = part === 'effects' ? mixedOver(photo, id) : undefined;
    const baked = await ports.bake(over ? { ...plan, over } : plan);
    if (baked) made.set(id, baked);
  }
  if (!made.size) return { problem: 'empty' };
  return guarded(
    photo,
    { also: (now) => [now.steps, now.groups] },
    (now) => {
      let on = now;
      for (const [id, baked] of made) {
        on = { ...on, ...madePixels(on, id, part, baked) };
      }
      return {
        label: part === 'effects' ? 'Flatten effects' : 'Flatten masks',
        steps: on.steps,
        groups: on.groups,
        selection: { kind: 'output' },
        result: [...made.keys()],
      };
    },
    [...made.values()].map(({ assetId }) => assetId),
  );
}

const NAMES: Record<StyleEffect, string> = {
  styleBevel: 'Bevel',
  styleStroke: 'Stroke',
  styleInnerShadow: 'Inner shadow',
  styleInnerGlow: 'Inner glow',
  styleSatin: 'Satin',
  styleOverlay: 'Color overlay',
  styleGradient: 'Gradient overlay',
  stylePattern: 'Pattern overlay',
  styleGlow: 'Outer glow',
  styleShadow: 'Drop shadow',
};

/** What an effect's picture is called in the list. */
const nameOf = ({ effect, part }: EffectPart) =>
  effect === 'styleBevel'
    ? part === 'light'
      ? 'Bevel light'
      : 'Bevel shade'
    : NAMES[effect];

/** Whether a layer has effects that show, to be taken off it. */
export const hasEffectLayers = (photo: PhotoDocument, id: string): boolean =>
  flattened(photo, 'effects', [id]).includes(id) &&
  ownStepOf(photo, id)?.values.styleBlendIf !== true;

/**
 * Photoshop's Create Layers: each effect of layer `id` on a layer of its
 * own, over or under what is on it as it was drawn, as strong and mixing as
 * it did; those on it kept inside its edge. They go together on one layer,
 * which has how it was laid. One undo; the result is the effects' layers,
 * from the lowest.
 */
export async function effectLayersFlow(
  photo: PhotoDocument,
  id: string,
  ports: Pick<PhotoPorts, 'effects'>,
): Promise<Flow<string[]>> {
  const own = ownStepOf(photo, id);
  const board = getTool(BOARD_TOOL);
  if (!own || !board || !hasEffectLayers(photo, id)) {
    return { problem: 'nothing' };
  }
  const drawn = await ports.effects(planOf(photo, id, strong), own.id);
  if (!drawn.length) return { problem: 'empty' };
  return guarded(
    photo,
    { also: (now) => [now.steps, now.groups] },
    (now) => {
      const group = now.groups[id];
      const holder = ownStepOf(now, id);
      if (!group || !holder) return null;
      const groups: Record<string, StepGroup> = { ...now.groups };
      /** A new layer on `parent`, and its own step. */
      const layerOn = (
        parent: string | undefined,
        name: string,
        values: Values,
        more: Partial<StepGroup> = {},
      ) => {
        const made = crypto.randomUUID();
        groups[made] = {
          id: made,
          name,
          enabled: true,
          board: true,
          ...(parent ? { parent } : {}),
          ...more,
        };
        return { id: made, step: toolStep(board, values, [], made) };
      };
      const blend = holder.values.blend ?? NORMAL;
      const all = layerOn(
        group.parent,
        group.name,
        { opacity: holder.values.opacity ?? 100, blend },
        // So each mixes with what is under them all, as it did.
        blend === NORMAL ? { passThrough: true } : {},
      );
      const fill = Number(holder.values.styleFill ?? 100);
      // Those on it mix with it alone, unless it is seen through.
      const isOne = fill === 100 && drawn.some(({ place }) => place === 'on');
      const one = isOne ? layerOn(all.id, group.name, {}) : null;
      const made = drawn.map(({ baked, ...part }) => {
        const layer = layerOn(
          part.place === 'on' ? (one?.id ?? all.id) : all.id,
          nameOf(part),
          {
            opacity: part.opacity,
            blend: part.blend,
            ...(part.inside ? { styleInside: true } : {}),
          },
        );
        const pixels = bitmapStep(baked, layer.id);
        return {
          ...part,
          id: layer.id,
          steps: pixels ? [layer.step, pixels] : [layer.step],
        };
      });
      groups[id] = { ...group, parent: one?.id ?? all.id };
      const mine = groupSteps(now, id);
      const { links: _links, ...rest } = holder;
      const plain: Step = {
        ...rest,
        values: {
          ...without(holder.values, 'style'),
          // What is on it shows as much as it did.
          opacity: fill,
          blend: NORMAL,
        },
      };
      const at = (place: EffectPart['place']) =>
        made.flatMap((each) => (each.place === place ? each.steps : []));
      const steps = now.steps.flatMap((step) => {
        if (step !== mine[0]) return mine.includes(step) ? [] : [step];
        return [
          all.step,
          ...at('under'),
          ...(one ? [one.step] : []),
          ...mine.map((each) => (each === holder ? plain : each)),
          ...at('on'),
          ...at('over'),
        ];
      });
      return {
        label: 'Effects to layers',
        steps,
        groups,
        selection: { kind: 'step', stepId: plain.id },
        result: made.map((each) => each.id),
      };
    },
    drawn.map(({ baked }) => baked.assetId),
  );
}
