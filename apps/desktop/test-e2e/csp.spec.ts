import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { CONNECT_PATHS, CSP, SCRIPT_PACKAGES, STREETS } from '../electron/csp';
import { expect, test } from './fixtures';

/*
 * The window runs code only from the CDN packages it pins, at their
 * versions (electron/csp.ts's SCRIPT_PACKAGES): each of those loads;
 * anything else on the same CDN (another version, anyone's GitHub files)
 * is refused. The CDN is a stand-in here, every module an empty one.
 */

const CDN = 'https://cdn.jsdelivr.net';

/**
 * Every CDN address the editor and the engine name (cdnConfig, and each
 * layer's own: ONNX Runtime, opentype.js, Hunspell and its dictionaries,
 * Fontsource, hyphenation, lensfun …), read from their sources,
 * so the list here is never a copy (RT-100). A template's address is its
 * part before the first `${`.
 */
function cdnAddresses(): string[] {
  const found = new Set<string>();
  const read = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) read(path);
      else if (/\.tsx?$/.test(entry.name)) {
        for (const [url] of readFileSync(path, 'utf8').matchAll(
          /https:\/\/cdn\.jsdelivr\.net\/[^'"`\s$]*/g,
        )) {
          found.add(url);
        }
      }
    }
  };
  for (const name of ['@photo/editor', '@photo/engine']) {
    read(dirname(require.resolve(name)));
  }
  return [...found].sort();
}

/** An address the window runs as code (import, a worker's script). */
const isCode = (url: string) => /(\.m?js|\/\+esm)$/.test(url);

const under = (url: string, paths: readonly string[]) =>
  paths.some((path) =>
    path.endsWith('/') ? url.startsWith(path) : url === path,
  );

test('every CDN address the editor and engine use is in the policy, and no more', () => {
  const addresses = cdnAddresses();
  expect(addresses.length).toBeGreaterThan(10);
  // Code only from the pinned packages; data from those and the pinned paths.
  expect(
    addresses.filter((url) => isCode(url) && !under(url, SCRIPT_PACKAGES)),
  ).toEqual([]);
  expect(
    addresses.filter(
      (url) => !under(url, [...SCRIPT_PACKAGES, ...CONNECT_PATHS]),
    ),
  ).toEqual([]);
  // Each data path is one something uses (RT-102: not the whole CDN).
  expect(
    CONNECT_PATHS.filter(
      (path) => !addresses.some((url) => under(url, [path])),
    ),
  ).toEqual([]);
  // The streets of Home's map come from one host, and are data alone.
  expect(CSP.split('; ').filter((rule) => rule.includes(STREETS))).toEqual([
    expect.stringMatching(/^connect-src /),
  ]);
  const connect = /connect-src ([^;]*)/.exec(CSP)?.[1].split(' ') ?? [];
  expect(connect).not.toContain(CDN);
  expect(connect).toEqual(
    expect.arrayContaining([...SCRIPT_PACKAGES, ...CONNECT_PATHS]),
  );
});

/** A module from each package the editor and the engine load code from. */
const PINNED = [
  ...cdnAddresses().filter(isCode),
  // What their modules import in turn (`+esm`), each package once.
  ...SCRIPT_PACKAGES.map((path) => `${path}+esm`),
].map((url) => url.slice(CDN.length));

const ELSEWHERE = [
  '/gh/someone/anything@main/x.js',
  '/npm/paper@0.12.18/dist/paper-core.js/+esm',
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
