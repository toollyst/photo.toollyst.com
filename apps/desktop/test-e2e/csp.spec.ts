import { expect, test } from './fixtures';

/*
 * The window runs code only from the CDN packages it pins, at their
 * versions (main.ts's SCRIPT_PACKAGES): each of those loads; anything else
 * on the same CDN (another version, anyone's GitHub files) is refused.
 * The CDN is a stand-in here, every module an empty one.
 */

const CDN = 'https://cdn.jsdelivr.net';

/** A module from each package the editor and the engine load code from. */
const PINNED = [
  '/npm/heic-to@1.5.2/dist/heic-to.min.js',
  '/npm/libraw-wasm@1.6.0/dist/index.js',
  '/npm/paper@0.12.18/dist/paper-core.js/+esm',
  '/npm/ag-psd@31.0.2/+esm',
  '/npm/pako@2.1.0/+esm',
  '/npm/base64-js@1.5.1/+esm',
  '/npm/pdfjs-dist@3.11.174/+esm',
  '/npm/@mediapipe/tasks-vision@1.1.0/vision_bundle.mjs',
  '/npm/onnxruntime-web@1.30.0/dist/ort.wasm.min.mjs',
  '/npm/opentype.js@2.0.0/dist/opentype.min.mjs',
  '/npm/nspell@2.1.5/+esm',
  '/npm/is-buffer@2.0.5/+esm',
];

const ELSEWHERE = [
  '/gh/someone/anything@main/x.js',
  '/npm/paper@0.12.19/dist/paper-core.js/+esm',
  '/npm/left-pad@1.3.0/+esm',
];

test('code comes only from the pinned CDN packages', async ({
  launch,
  consoleErrors,
}) => {
  const { app, page } = await launch();
  await app.context().route(`${CDN}/**`, (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: 'export default 1;',
    }),
  );
  const load = (paths: string[]) =>
    page.evaluate(
      (urls) =>
        Promise.all(
          urls.map((url) =>
            import(/* webpackIgnore: true */ url).then(
              () => 'loaded',
              () => 'refused',
            ),
          ),
        ),
      paths.map((path) => CDN + path),
    );
  expect(await load(PINNED)).toEqual(PINNED.map(() => 'loaded'));
  expect(await load(ELSEWHERE)).toEqual(ELSEWHERE.map(() => 'refused'));
  // The refusals are the policy's, said on the console: nothing else.
  expect(consoleErrors.length).toBeGreaterThan(0);
  expect(
    consoleErrors.every((line) => /Content Security Policy|import/i.test(line)),
    consoleErrors.join('\n'),
  ).toBe(true);
  consoleErrors.splice(0);
});
