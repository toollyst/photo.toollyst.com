import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { signedBuild } from '../scripts/signed.mjs';

/*
 * What holds for the app people install, read from its main process's
 * source: tests can only launch the build unpacked.
 */

const ELECTRON = join(__dirname, '..', 'electron');
const DESKTOP = join(__dirname, '..');

const builderConfig = () =>
  readFileSync(join(DESKTOP, 'electron-builder.yml'), 'utf8');

/** A top-level section of electron-builder.yml, as its text. */
const section = (config: string, name: string) =>
  new RegExp(`^${name}:\\n((?:[ \\t]+.*\\n?|#.*\\n?)+)`, 'm').exec(
    config,
  )?.[1] ?? '';

const sources = () =>
  readdirSync(ELECTRON)
    .filter((file) => file.endsWith('.ts'))
    .map((file) => ({
      file,
      text: readFileSync(join(ELECTRON, file), 'utf8'),
    }));

test('the installed app reads no test variables: each goes through testEnv (RT-42)', () => {
  const read = sources()
    .filter(({ file }) => file !== 'test-env.ts')
    .flatMap(({ file, text }) =>
      [
        ...text.matchAll(/process\.env(?:\.|\[\s*['"`])(PHOTO_DESKTOP_\w+)/g),
      ].map((found) => `${file}: ${found[1]}`),
    );
  expect(read).toEqual([]);
});

test('the packaged app is fused: no Node switches, code only from its checked asar (RT-41)', () => {
  const config = readFileSync(
    join(__dirname, '..', 'electron-builder.yml'),
    'utf8',
  );
  const fuses = /^electronFuses:\n((?:[ \t]+.*\n?|#.*\n?)+)/m.exec(config)?.[1];
  const set = Object.fromEntries(
    [...(fuses ?? '').matchAll(/^\s+(\w+):\s*(true|false)\s*$/gm)].map(
      (found) => [found[1], found[2] === 'true'],
    ),
  );
  expect(set).toMatchObject({
    runAsNode: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    onlyLoadAppFromAsar: true,
    enableEmbeddedAsarIntegrityValidation: true,
    // The window is served from app://, never file://.
    grantFileProtocolExtraPrivileges: false,
  });
});

test('the packaged app carries no source maps (RT-53)', () => {
  const files = [
    ...section(builderConfig(), 'files').matchAll(/^\s+-\s+['"]?([^'"\n]+)/gm),
  ].map((found) => found[1].trim());
  expect(files).toContain('!**/*.map');
});

test('the updater runs only in a signed build, and says when it fails (RT-101)', () => {
  // Unsigned today (mac.identity: null): no updates.
  expect(signedBuild(builderConfig())).toBe(false);
  expect(signedBuild('mac:\n  identity: null\n')).toBe(false);
  expect(signedBuild('mac:\n  identity: "Developer ID Application: T"\n')).toBe(
    true,
  );
  // Every platform it packages is signed, or none updates.
  expect(signedBuild('mac:\n  identity: "T"\nwin:\n  target: nsis\n')).toBe(
    false,
  );
  expect(
    signedBuild(
      'mac:\n  identity: "T"\nwin:\n  signtoolOptions:\n    certificateSubjectName: T\n',
    ),
  ).toBe(true);
  // The bundle is told, and main asks before it checks.
  expect(
    readFileSync(join(DESKTOP, 'scripts', 'build-electron.mjs'), 'utf8'),
  ).toMatch(/__SIGNED_BUILD__:\s*JSON\.stringify\(signedBuild\(/);
  const main = readFileSync(join(ELECTRON, 'main.ts'), 'utf8');
  const updates =
    /async function checkForUpdates\(\)[\s\S]*?\n}\n/.exec(main)?.[0] ?? '';
  expect(updates).toMatch(/!__SIGNED_BUILD__/);
  // An error is said, never swallowed.
  expect(updates).not.toMatch(/catch\s*(\([^)]*\))?\s*\{\s*(\/\/[^\n]*\s*)*\}/);
});

test('Windows is packaged too: an installer for x64 and arm64 (RT-112)', () => {
  const win = section(builderConfig(), 'win');
  expect(win).toMatch(/target:\s*nsis/);
  expect(win).toMatch(/x64/);
  expect(win).toMatch(/arm64/);
  // The file types are the top-level ones, which Windows' installer uses too.
  expect(section(builderConfig(), 'fileAssociations')).toMatch(/ext:/);
  const { scripts } = JSON.parse(
    readFileSync(join(DESKTOP, 'package.json'), 'utf8'),
  ) as { scripts: Record<string, string> };
  expect(scripts['package:win']).toMatch(/electron-builder --win/);
});
