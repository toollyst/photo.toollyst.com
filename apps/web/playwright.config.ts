import { defineConfig, devices } from '@playwright/test';

// Override when another checkout is already serving on the default port.
const PORT = Number(process.env.E2E_PORT ?? 4173);
// The site as it ships (out-site/), on the next port.
const SITE_PORT = PORT + 1;

/**
 * The engine computes on WebGPU (docs/high-bit-pipeline.md, P7): every
 * project that opens a photo turns it on, on the Mac's GPU. Without
 * `--use-angle=metal` Chromium takes the software adapter (SwiftShader).
 */
const WEBGPU = {
  launchOptions: {
    args: [
      '--enable-unsafe-webgpu',
      // Linux (the cloud, CI) has no Metal: the software adapter there.
      process.platform === 'darwin'
        ? '--use-angle=metal'
        : '--enable-unsafe-swiftshader',
    ],
  },
};

/**
 * End-to-end tests run against the static export, like production.
 * Run `pnpm test:e2e` (it builds first). Two builds: the site as it ships
 * (`site`, `site-mobile`, `site-tablet`: test-e2e/site/), and a test build with the studio
 * around it for the editor and the engine (every other project). The
 * studio's Home as the Mac app shows it is apps/desktop/test-e2e's.
 */
export default defineConfig<{ pageFonts: boolean }>({
  testDir: './test-e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Run again only for the recording of how it failed: a test that passes
  // the second time still fails the run.
  failOnFlakyTests: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Recording every test takes a third of the run's time: only a retry is
    // recorded (CI's), and by hand a failure is run again with `--trace on`.
    trace: 'on-first-retry',
  },
  projects: [
    // E-03's diagnosis (test-e2e/diag), gone with it.
    ...(process.env.DIAG
      ? [
          {
            name: 'diag',
            use: {
              ...devices['Desktop Chrome'],
              viewport: { width: 1280, height: 800 },
              ...WEBGPU,
            },
            timeout: 120_000,
            testMatch: /diag\/.*\.spec\.ts/,
          },
        ]
      : []),
    // The speed budget's bench, only when asked (`pnpm test:e2e:bench`):
    // the engine on the GPU, as the desktop app runs it.
    ...(process.env.BENCH
      ? [
          {
            name: 'bench',
            use: {
              ...devices['Desktop Chrome'],
              viewport: { width: 1280, height: 800 },
              launchOptions: {
                args: [
                  '--use-angle=metal',
                  '--enable-unsafe-webgpu',
                  '--ignore-gpu-blocklist',
                ],
              },
            },
            testMatch: /bench\/.*\.spec\.ts/,
          },
        ]
      : []),
    {
      // The engine as an agent drives it: no screen element, so a change
      // to the screens alone doesn't need these (`pnpm test:e2e:screens`).
      name: 'engine',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        ...WEBGPU,
        pageFonts: false,
      },
      testMatch: /engine\/.*\.spec\.ts/,
      testIgnore: /engine\/gpu-.*\.spec\.ts/,
    },
    {
      // The GPU engine's gates (docs/high-bit-pipeline.md §4): its layers
      // against the 8-bit engine's frozen goldens and exact values, the
      // pipeline against its layers, a lost device, on the Mac's GPU.
      name: 'engine-gpu',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        ...WEBGPU,
      },
      testMatch: /engine\/gpu-.*\.spec\.ts/,
      testIgnore: /engine\/gpu-performance\.spec\.ts/,
    },
    // G5's bench (docs/high-bit-pipeline.md §4), only when asked (`pnpm
    // test:e2e:performance`, it takes long): both engines' times, written
    // to test-results, no budget asserted. On the Mac's GPU, and on
    // SwiftShader with `SWIFTSHADER` too (`…:swiftshader`).
    ...(process.env.PERF
      ? [
          {
            name: 'engine-gpu-performance',
            use: {
              ...devices['Desktop Chrome'],
              viewport: { width: 1280, height: 800 },
              launchOptions: {
                args: ['--enable-unsafe-webgpu', '--use-angle=metal'],
              },
            },
            timeout: 0,
            testMatch: /engine\/gpu-performance\.spec\.ts/,
          },
          ...(process.env.SWIFTSHADER
            ? [
                {
                  name: 'engine-gpu-performance-swiftshader',
                  use: {
                    ...devices['Desktop Chrome'],
                    viewport: { width: 1280, height: 800 },
                    launchOptions: {
                      args: [
                        '--enable-unsafe-webgpu',
                        '--enable-unsafe-swiftshader',
                      ],
                    },
                  },
                  metadata: { adapter: 'swiftshader', gpuSlowdown: 8 },
                  timeout: 0,
                  testMatch: /engine\/gpu-performance\.spec\.ts/,
                },
              ]
            : []),
        ]
      : []),
    // The same GPU engine on SwiftShader (G8: the same results, within
    // 1/4096, where there is no GPU), only when asked (`pnpm
    // test:e2e:swiftshader`, it is slow): WebGPU without `--use-angle=metal`
    // takes Chromium's fallback adapter, which computes on the CPU, so each
    // test has `gpuSlowdown` times its time. Its 2D canvas draws on the CPU
    // (`canvas: 'cpu'`), otherwise than the Mac's GPU canvas: the goldens,
    // whose pictures it draws, are left out, and so are the parity checks
    // whose reference is the 8-bit engine it draws (`EIGHT_BIT_ON_CPU_CANVAS`
    // in engine/gpu-gates.ts); every check against the exact result stays.
    ...(process.env.SWIFTSHADER
      ? [
          {
            name: 'engine-gpu-swiftshader',
            use: {
              ...devices['Desktop Chrome'],
              viewport: { width: 1280, height: 800 },
              launchOptions: {
                args: ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader'],
              },
            },
            metadata: { adapter: 'swiftshader', gpuSlowdown: 8, canvas: 'cpu' },
            timeout: 8 * 30_000,
            testMatch: /engine\/gpu-(parity|device)\.spec\.ts/,
          },
        ]
      : []),
    {
      // The site as the web ships it: no studio.
      name: 'site',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        baseURL: `http://localhost:${SITE_PORT}`,
      },
      testMatch: /site\/.*\.spec\.ts/,
      testIgnore: /(mobile|tablet)\.spec\.ts/,
    },
    {
      name: 'site-mobile',
      use: {
        ...devices['Pixel 7'],
        browserName: 'chromium',
        baseURL: `http://localhost:${SITE_PORT}`,
      },
      testMatch: /site\/.*mobile\.spec\.ts/,
    },
    {
      // The site on a tablet held upright, touch only.
      name: 'site-tablet',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 820, height: 1180 },
        deviceScaleFactor: 2,
        hasTouch: true,
        isMobile: true,
        baseURL: `http://localhost:${SITE_PORT}`,
      },
      testMatch: /site\/.*tablet\.spec\.ts/,
    },
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        ...WEBGPU,
      },
      testIgnore: [
        /engine\//,
        /site\//,
        /bench\//,
        /diag\//,
        /(mobile|tablet)\.spec\.ts/,
      ],
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], browserName: 'chromium', ...WEBGPU },
      testMatch: /mobile\.spec\.ts/,
      testIgnore: /site\//,
    },
    {
      // A tablet held upright (the design's 820 × 1180), touch only.
      name: 'tablet',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 820, height: 1180 },
        deviceScaleFactor: 2,
        hasTouch: true,
        isMobile: true,
        ...WEBGPU,
      },
      testMatch: /tablet\.spec\.ts/,
      testIgnore: /site\//,
    },
  ],
  webServer: [
    {
      command: 'node test-e2e/serve.mjs',
      port: PORT,
      reuseExistingServer: !process.env.CI,
      env: { PORT: String(PORT) },
    },
    {
      command: 'node test-e2e/serve.mjs',
      port: SITE_PORT,
      reuseExistingServer: !process.env.CI,
      env: { PORT: String(SITE_PORT), OUT: 'out-site' },
    },
  ],
});
