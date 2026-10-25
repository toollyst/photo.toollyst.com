import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * Opening the worker's device: right after a device is lost the browser
 * may have no adapter to give for a moment (its GPU process starting
 * again, SwiftShader's too); the engine asks again before it says there
 * is no GPU, and takes the software adapter when there is no other.
 */

/** A stand-in adapter whose device is never lost. */
function adapter(software = false) {
  const device = {
    lost: new Promise(() => {}),
    onuncapturederror: null,
  };
  return {
    limits: {
      maxBufferSize: 1,
      maxStorageBufferBindingSize: 1,
      maxTextureDimension2D: 1,
    },
    features: new Set<string>(),
    info: { isFallbackAdapter: software },
    requestDevice: async () => device,
    device,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

describe('opening the GPU device', () => {
  it('asks again when the browser has no adapter for a moment', async () => {
    vi.useFakeTimers();
    const given = adapter();
    let asked = 0;
    vi.stubGlobal('navigator', {
      gpu: {
        requestAdapter: async () => (++asked > 4 ? given : null),
      },
    });
    const { gpuDevice } = await import('../../src/render/gpu/device');
    const opening = gpuDevice();
    await vi.runAllTimersAsync();
    expect(await opening).toBe(given.device);
    // The GPU and the software adapter asked each time.
    expect(asked).toBe(5);
  });

  it('takes the software adapter when there is no GPU, and says so once', async () => {
    const software = adapter(true);
    vi.stubGlobal('navigator', {
      gpu: {
        requestAdapter: async (options?: { forceFallbackAdapter?: boolean }) =>
          options?.forceFallbackAdapter ? software : null,
      },
    });
    const { deviceWasLost, gpuDevice, isSoftwareDevice, onDeviceNotice } =
      await import('../../src/render/gpu/device');
    const notices: string[] = [];
    onDeviceNotice((notice) => notices.push(notice));
    const opened = await gpuDevice();
    expect(opened).toBe(software.device);
    expect(isSoftwareDevice(opened as GPUDevice)).toBe(true);
    expect(notices).toEqual(['software']);
    // Lost and opened again on the software adapter: not said again.
    deviceWasLost(opened as GPUDevice);
    await gpuDevice();
    expect(notices).toEqual(['software']);
  });

  it('says there is no GPU only after asking a while', async () => {
    vi.useFakeTimers();
    let asked = 0;
    vi.stubGlobal('navigator', {
      gpu: {
        requestAdapter: async () => {
          asked++;
          return null;
        },
      },
    });
    const { gpuDevice } = await import('../../src/render/gpu/device');
    const opening = gpuDevice();
    opening.catch(() => {});
    await vi.runAllTimersAsync();
    await expect(opening).rejects.toThrow('no GPU the engine can use');
    expect(asked).toBeGreaterThan(6);
  });
});
