import { app } from 'electron';

import { testEnv } from './test-env';

/*
 * The GPU the window's engine computes on. Chromium gives WebGPU's
 * software adapter (SwiftShader, `forceFallbackAdapter`) only with
 * `enable-unsafe-webgpu`: without it a Mac or PC with no GPU the engine
 * can use has no engine at all. The user (2026-10-25): such a device runs
 * the same engine on SwiftShader, slower, told once, never refused
 * (RT-169). The switch also lifts WebGPU's blocklist and opens its unsafe
 * APIs, which keep the open web's pages in check; the window shows only
 * the app's own build (`csp.ts`, `ipc.ts`).
 *
 * Tests: `PHOTO_DESKTOP_SOFTWARE_GPU=1` is a device without a GPU, its
 * only adapter the software one.
 */
export function chooseGpu() {
  app.commandLine.appendSwitch('enable-unsafe-webgpu');
  if (testEnv('PHOTO_DESKTOP_SOFTWARE_GPU') === '1') {
    app.commandLine.appendSwitch('use-webgpu-adapter', 'swiftshader');
  }
}
