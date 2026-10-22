import { getLayerSpec, type Rect } from '@photo/engine';

import { areaJob, areaMaskFor, maskValues } from './area';
import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import { editStepProps } from './edits';
import type { Flow, PhotoPorts } from './flows';
import { addLayer } from './layers';

/*
 * Photoshop's Generative Fill and Generate Image, by a model on the device:
 * what it makes is a Generated layer of pixels (every variation kept, the
 * words and the seed with them) in the part of the picture it made, masked
 * to the selection as it was. So it moves, its mask paints, a variation is
 * picked or more are made, by hand like any layer; nothing about drawing
 * it needs the model.
 */

export const GENERATED_TOOL = 'layer:generated';

/** How many variations a layer keeps at most (the spec's). */
const MOST = () =>
  (getLayerSpec('generated')?.props.variants as { max?: number } | undefined)
    ?.max ?? 12;

/** What to generate. */
export type GenerateInput = {
  /** What to make, in words. */
  prompt: string;
  seed: number;
  /** Variations, 1–4. */
  count?: number;
  /** A Generated layer to make more variations of, in its own part and mask. */
  stepId?: string;
};

const placementOf = (box: Rect) => ({ ...box, rotation: 0 });

/** The name a Generated layer takes: its words, short. */
export function generatedName(prompt: string): string {
  const words = prompt.trim().split(/\s+/).filter(Boolean);
  return words.length ? words.slice(0, 6).join(' ') : 'Generated';
}

/**
 * Generative Fill: the selection filled with what the device's model makes
 * of the picture and the words, as a Generated layer on top masked to the
 * selection (which is let go, as Photoshop does); without a selection, a
 * picture made from the words alone over the whole canvas (Generate
 * Image). With `stepId`, more variations of that Generated layer, made in
 * its part and mask with what is under it: added to it, the first new one
 * shown. The new or changed step is the result.
 */
export async function generativeFillFlow(
  photo: PhotoDocument,
  input: GenerateInput,
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset' | 'generate'>,
): Promise<Flow<string>> {
  if (!ports.generate) return { problem: 'no-generator' };
  const count = Math.min(4, Math.max(1, Math.round(input.count ?? 1)));
  const prompt = input.prompt.trim();
  if (input.stepId) {
    const step = photo.steps.find((each) => each.id === input.stepId);
    if (step?.toolId !== GENERATED_TOOL) return { problem: 'nothing' };
    // Its own coverage is where: the part it is in, its mask.
    const mask = areaJob(photo, {
      parts: [{ op: 'add', shape: { kind: 'layer', id: step.id } }],
      feather: 0,
      invert: false,
    });
    const under = {
      steps: photo.steps.map((each) =>
        each.id === step.id ? { ...each, enabled: false } : each,
      ),
      groups: photo.groups,
    };
    const placement = step.values.placement as Rect;
    const made = await ports.generate({
      prompt: prompt || String(step.values.prompt ?? ''),
      count,
      seed: input.seed,
      mask,
      under,
      box: placement,
    });
    if ('problem' in made) return made;
    return {
      make: (now) =>
        addVariants(now, step.id, made.variants, prompt, input.seed),
      assets: made.variants,
    };
  }
  const mask = photo.area ? await areaMaskFor(photo, ports) : null;
  if (photo.area && !mask) return { problem: 'nothing' };
  const made = await ports.generate({
    prompt,
    count,
    seed: input.seed,
    mask: photo.area ? areaJob(photo) : null,
    under: photo,
  });
  if ('problem' in made) return made;
  return {
    make: (now, others) => {
      const added = addLayer(
        { ...now, selection: { kind: 'output' } },
        {
          toolId: GENERATED_TOOL,
          values: {
            prompt,
            seed: input.seed,
            variants: made.variants.slice(0, MOST()),
            variant: 1,
            placement: placementOf(made.box),
            ...(mask ? maskValues(mask) : {}),
          },
          name: generatedName(prompt),
        },
        others,
      );
      return (
        added && {
          ...added,
          label: mask ? 'Generative Fill' : 'Generate Image',
          area: null,
        }
      );
    },
    assets: [
      ...made.variants,
      ...(mask?.kind === 'pixels' ? [mask.assetId] : []),
    ],
  };
}

/**
 * More variations on a Generated layer: added after its own (the oldest let
 * go past the most it keeps), the first new one shown, its words and seed
 * the newest's. Null when it is not a Generated layer or nothing came.
 */
export function addVariants(
  photo: PhotoDocument,
  stepId: string,
  variants: readonly string[],
  prompt: string,
  seed: number,
): Edit<string> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  if (step?.toolId !== GENERATED_TOOL || !variants.length) return null;
  const had = (step.values.variants as string[] | undefined) ?? [];
  const all = [...had, ...variants].slice(-MOST());
  const edit = editStepProps(photo, stepId, [
    ['layer.variants', all],
    ['layer.variant', all.length - variants.length + 1],
    ['layer.seed', seed],
    ...(prompt ? [['layer.prompt', prompt] as [string, unknown]] : []),
  ]);
  return edit && { ...edit, label: 'Generate variations', result: stepId };
}

/** Shows a Generated layer's variation `variant` (from 1). Null when it has no such one. */
export function pickVariant(
  photo: PhotoDocument,
  stepId: string,
  variant: number,
): Edit<string> | null {
  const step = photo.steps.find((each) => each.id === stepId);
  const count = (step?.values.variants as string[] | undefined)?.length ?? 0;
  if (step?.toolId !== GENERATED_TOOL || variant < 1 || variant > count) {
    return null;
  }
  const edit = editStepProps(photo, stepId, [['layer.variant', variant]]);
  return edit && { ...edit, label: 'Pick a variation', result: stepId };
}
