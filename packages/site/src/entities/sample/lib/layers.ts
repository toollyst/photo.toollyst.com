import type { Sample } from '../model/types';

/** What kind of layer a step added, for its icon. */
export type SampleLayerKind = 'text' | 'shape' | 'gradient' | 'adjust';

/** A layer a sample has so far: its name and kind, the step that added it. */
export type SampleLayer = { name: string; kind: SampleLayerKind; step: number };

// The kinds the samples add as layers; crop and resize change the canvas,
// so in the app they are the photo's settings, not rows in the stack.
const KINDS: Record<string, SampleLayerKind> = {
  text: 'text',
  shape: 'shape',
  gradient: 'gradient',
  adjust: 'adjust',
  tone: 'adjust',
  vignette: 'adjust',
  'black-white': 'adjust',
};

/** A step that looked back and fixed something: its name is no layer's. */
const isFix = (name: string) => name.startsWith('Look:');

/** The layers after step `index`, the newest first, as the stack lists them. */
export function layersAt(sample: Sample, index: number): SampleLayer[] {
  const layers: SampleLayer[] = [];
  sample.steps.slice(0, index + 1).forEach((step, at) => {
    const [tool, kind] = step.tool.split(' · ');
    const known = tool === 'add_layer' ? KINDS[kind ?? ''] : undefined;
    if (known && !isFix(step.name))
      layers.unshift({ name: step.name, kind: known, step: at });
  });
  return layers;
}
