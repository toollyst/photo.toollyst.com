/*
 * Worker only. The GPU the engine computes on: one device for the worker,
 * asked for with the adapter's own limits (a 24 MP float picture is 384 MB,
 * over WebGPU's default 256 MB buffer). Without a GPU it can use, the
 * engine runs the same on the software adapter (SwiftShader, which
 * computes on the CPU), slower, and says so once (the user, 2026-10-25:
 * never a refusal). A lost device (the GPU process restarted, the machine
 * slept) is let go, and the next use opens a new one; what was on the old
 * one is read back from the disk's scratch or computed again from the
 * steps (`cache.ts`).
 */

/** What the engine needs beyond core WebGPU, when the adapter has it. */
const FEATURES: GPUFeatureName[] = [
  'float32-filterable',
  'float32-blendable',
  'shader-f16',
];

/** What a bench asks of the next device besides (`openWith`). */
let more: GPUFeatureName[] = [];

/** For a bench: the next device opened has these too, where the adapter does. */
export function openWith(features: GPUFeatureName[]) {
  more = features;
}

let device: Promise<GPUDevice> | null = null;
const lostListeners = new Set<(lost: GPUDevice) => void>();
/** Devices lost: anything still holding their textures holds nothing. */
const lostDevices = new WeakSet<GPUDevice>();
/** Devices on the software adapter (SwiftShader), which computes on the CPU. */
const softwareDevices = new WeakSet<GPUDevice>();

/** Whether `of` is on the software adapter (`isSoftware`). */
export const isSoftwareDevice = (of: GPUDevice) => softwareDevices.has(of);

/** Why the engine runs slower than it could (the software adapter); told once. */
export type DeviceNotice = 'software';

let noticeListener: ((notice: DeviceNotice) => void) | null = null;
let noticed = false;

/** Told once when the engine runs on the software adapter (`DeviceNotice`). */
export function onDeviceNotice(listener: (notice: DeviceNotice) => void) {
  noticeListener = listener;
}

/** The worker's device, opened on first use. Throws when there is no WebGPU at all. */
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

/** Runs `listener` whenever a device is lost (its pictures are gone), with that device. */
export function onDeviceLost(listener: (lost: GPUDevice) => void): () => void {
  lostListeners.add(listener);
  return () => lostListeners.delete(listener);
}

/** Whether `of` was lost: what it holds is gone, and nothing more may go on it. */
export const isLost = (of: GPUDevice) => lostDevices.has(of);

/** How long to wait between asks for an adapter, in ms: about 6 s in all. */
const ASK_AGAIN = [100, 200, 400, 800, 1600, 3200];

/**
 * The adapter: the GPU when there is one the engine can use, else the
 * software one. Right after a device is lost the browser may have none to
 * give while its GPU process starts again (SwiftShader's too), so it is
 * asked again a few times before there is said to be none.
 */
async function adapterOf(gpu: GPU): Promise<GPUAdapter | null> {
  for (let tries = 0; ; tries++) {
    const adapter =
      (await gpu
        .requestAdapter({ powerPreference: 'high-performance' })
        .catch(() => null)) ??
      (await gpu
        .requestAdapter({ forceFallbackAdapter: true })
        .catch(() => null));
    if (adapter || tries >= ASK_AGAIN.length) return adapter;
    await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN[tries]));
  }
}

/** Work met pictures of a device lost meanwhile: it is done again on the new one. */
export class DeviceLost extends Error {
  constructor() {
    super('The GPU was lost meanwhile.');
  }
}

/** How many times work is done again when the device is lost while it runs. */
const AGAIN = 3;

/**
 * `work` done on one device from start to end: when the device is lost
 * while it runs (it fails, or what it made is gone with the device), it
 * is done again on the new one, from what is kept (the scratch) or
 * computed again.
 */
export async function onSteadyDevice<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    const device = await gpuDevice();
    try {
      const value = await work();
      if (!isLost(device) || tries >= AGAIN) return value;
    } catch (error) {
      const lost = error instanceof DeviceLost || (await lostNow(device));
      if (!lost || tries >= AGAIN) throw error;
    }
  }
}

/** Whether `of` is lost, waiting a task for word of it (work on it may fail first). */
function lostNow(of: GPUDevice): Promise<boolean> {
  if (isLost(of)) return Promise.resolve(true);
  return Promise.race([
    of.lost.then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 0)),
  ]);
}

/** Whether an adapter computes on the CPU (SwiftShader). */
export function isSoftware(adapter: GPUAdapter): boolean {
  const info = (
    adapter as GPUAdapter & {
      info?: { isFallbackAdapter?: boolean; architecture?: string };
      isFallbackAdapter?: boolean;
    }
  ).info;
  return (
    info?.isFallbackAdapter === true ||
    (adapter as { isFallbackAdapter?: boolean }).isFallbackAdapter === true ||
    /swiftshader/i.test(info?.architecture ?? '')
  );
}

async function open(): Promise<GPUDevice> {
  const gpu = navigator.gpu;
  if (!gpu) {
    throw new Error('This browser has no WebGPU, which the engine runs on.');
  }
  const adapter = await adapterOf(gpu);
  if (!adapter) throw new Error('This device has no GPU the engine can use.');
  const { limits } = adapter;
  const opened = await adapter.requestDevice({
    requiredFeatures: [...FEATURES, ...more].filter((feature) =>
      adapter.features.has(feature),
    ),
    requiredLimits: {
      maxBufferSize: limits.maxBufferSize,
      maxStorageBufferBindingSize: limits.maxStorageBufferBindingSize,
      maxTextureDimension2D: limits.maxTextureDimension2D,
    },
  });
  if (isSoftware(adapter)) {
    softwareDevices.add(opened);
    if (!noticed) {
      noticed = true;
      noticeListener?.('software');
    }
  }
  // A pass the GPU refused (a shader or binding error) would otherwise
  // leave its picture blank without a word.
  opened.onuncapturederror = (event) => {
    console.error(`GPU: ${event.error.message}`);
  };
  void opened.lost.then(() => deviceWasLost(opened));
  return opened;
}

/**
 * What happens when a device is lost: it is let go (the next use opens a
 * new one), and everything holding its pictures hears it
 * (`onDeviceLost`). Its `lost` promise calls it; tests call it on a
 * stand-in device.
 */
export function deviceWasLost(of: GPUDevice) {
  if (lostDevices.has(of)) return;
  lostDevices.add(of);
  void device?.then(
    (now) => {
      if (now === of) device = null;
    },
    () => {},
  );
  for (const listener of lostListeners) listener(of);
}
