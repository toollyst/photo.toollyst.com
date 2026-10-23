/*
 * Worker only. The GPU the engine computes on: one device for the worker,
 * asked for with the adapter's own limits (a 24 MP float picture is 384 MB,
 * over WebGPU's default 256 MB buffer). A lost device (the GPU process
 * restarted, the machine slept) is let go, and the next use opens a new
 * one; what was on the old one is computed again from the steps.
 */

/** What the engine needs beyond core WebGPU, when the adapter has it. */
const FEATURES: GPUFeatureName[] = [
  'float32-filterable',
  'float32-blendable',
  'shader-f16',
];

let device: Promise<GPUDevice> | null = null;
const lostListeners = new Set<() => void>();

/** The worker's device, opened on first use. Throws when there is no GPU at all. */
export function gpuDevice(): Promise<GPUDevice> {
  if (!device) {
    const opening = open();
    device = opening;
    opening.catch(() => {
      if (device === opening) device = null;
    });
  }
  return device;
}

/** Runs `listener` whenever the device is lost (its pictures are gone). */
export function onDeviceLost(listener: () => void): () => void {
  lostListeners.add(listener);
  return () => lostListeners.delete(listener);
}

async function open(): Promise<GPUDevice> {
  const adapter = await navigator.gpu?.requestAdapter({
    powerPreference: 'high-performance',
  });
  if (!adapter) throw new Error('This device has no GPU the engine can use.');
  const { limits } = adapter;
  const opened = await adapter.requestDevice({
    requiredFeatures: FEATURES.filter((feature) =>
      adapter.features.has(feature),
    ),
    requiredLimits: {
      maxBufferSize: limits.maxBufferSize,
      maxStorageBufferBindingSize: limits.maxStorageBufferBindingSize,
      maxTextureDimension2D: limits.maxTextureDimension2D,
    },
  });
  // A pass the GPU refused (a shader or binding error) would otherwise
  // leave its picture blank without a word.
  opened.onuncapturederror = (event) => {
    console.error(`GPU: ${event.error.message}`);
  };
  const current = device;
  void opened.lost.then(() => {
    if (device === current) device = null;
    for (const listener of lostListeners) listener();
  });
  return opened;
}
