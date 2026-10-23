import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

/*
 * What holds for the app people install, read from its main process's
 * source: tests can only launch the build unpacked.
 */

const ELECTRON = join(__dirname, '..', 'electron');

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
  });
});
