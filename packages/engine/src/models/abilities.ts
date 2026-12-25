import type { ModelAbilities } from './catalog';

/*
 * What the models of the catalog may need of a device (`needs`), asked of
 * its GPU: the same question in the window, which picks a model and
 * downloads it, and in the model worker, which runs it.
 */

type Adapter = {
  limits: { maxStorageBuffersPerShaderStage: number };
  features: { has(feature: string): boolean };
};

let abilities: Promise<ModelAbilities> | null = null;

/** What this device can run: WebGPU with room for large graphs, half floats. */
export function deviceAbilities(): Promise<ModelAbilities> {
  abilities ??= (async () => {
    const { gpu } = navigator as {
      gpu?: { requestAdapter(): Promise<Adapter | null> };
    };
    const adapter = await gpu?.requestAdapter().catch(() => null);
    return {
      webgpu: (adapter?.limits.maxStorageBuffersPerShaderStage ?? 0) >= 8,
      f16: adapter?.features.has('shader-f16') ?? false,
    };
  })();
  return abilities;
}
