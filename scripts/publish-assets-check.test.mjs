// What `pnpm assets:publish` lets into the public assets repository.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkAssets, parseStatus } from './publish-assets-check.mjs';

const CREDITS = `# Credits

- \`photo/samples/white-background-source.jpg\`: photo by Someone on Unsplash

## Home samples

- \`postcard\` (AI): photo by Someone on Unsplash

## Sample replays

- \`dusk-house\`: photo by Someone on Pexels
- \`noodle-brand\`: drawn on a blank canvas, no photo
`;

const entry = (status, path) => `${status} ${path}\0`;
const check = (status, credits = CREDITS) =>
  checkAssets({ entries: parseStatus(status), credits });

describe('the files to publish', () => {
  it('are listed with what happens to each', () => {
    const { files, problems } = check(
      entry('??', 'photo/replays/dusk-house/01.webp') +
        entry(' M', 'photo/replays/noodle-brand/after.webp') +
        entry(' D', 'photo/samples/postcard.webp') +
        entry('A ', 'photo/samples/postcard.toollyst') +
        entry('M ', 'CREDITS.md'),
    );
    assert.deepEqual(problems, []);
    assert.deepEqual(files, [
      { path: 'photo/replays/dusk-house/01.webp', change: 'new' },
      { path: 'photo/replays/noodle-brand/after.webp', change: 'changed' },
      { path: 'photo/samples/postcard.webp', change: 'removed' },
      { path: 'photo/samples/postcard.toollyst', change: 'new' },
      { path: 'CREDITS.md', change: 'changed' },
    ]);
  });

  it('keep a sample credited by its source photo', () => {
    const { problems } = check(
      entry(' M', 'photo/samples/white-background-result.webp'),
    );
    assert.deepEqual(problems, []);
  });

  it('refuse system junk anywhere', () => {
    const { problems } = check(
      entry('??', '.DS_Store') +
        entry('??', 'photo/replays/dusk-house/.DS_Store') +
        entry('??', 'photo/replays/dusk-house/._01.webp') +
        entry('??', 'photo/Thumbs.db') +
        entry('??', 'photo/desktop.ini'),
    );
    assert.equal(problems.length, 5);
    for (const problem of problems) assert.match(problem, /junk/);
  });

  it('refuse a file where the site reads nothing', () => {
    const { problems } = check(
      entry('??', 'photo/replays/dusk-house/1.webp') +
        entry('??', 'photo/replays/dusk-house/01.png') +
        entry('??', 'photo/replays/dusk-house/raw/01.webp') +
        entry('??', 'photo/other/a.jpg') +
        entry('??', 'notes.txt') +
        entry('??', 'photo/samples/Big Photo.jpg'),
    );
    assert.equal(problems.length, 6);
    for (const problem of problems) assert.match(problem, /site reads/);
  });

  it('refuse a new photo without a credit', () => {
    const { problems } = check(
      entry('??', 'photo/replays/new-poster/01.webp') +
        entry('??', 'photo/samples/new-card.webp'),
    );
    assert.equal(problems.length, 2);
    assert.match(problems[0], /new-poster.*CREDITS\.md/);
    assert.match(problems[1], /new-card.*CREDITS\.md/);
  });

  it("take a replay's credit only from the replays", () => {
    // `postcard` is credited as a home sample, not as a replay.
    const { problems } = check(entry('??', 'photo/replays/postcard/01.webp'));
    assert.equal(problems.length, 1);
    assert.match(problems[0], /postcard/);
  });

  it('take a credit added in the same publish', () => {
    const { problems } = check(
      entry('??', 'photo/replays/new-poster/01.webp') +
        entry(' M', 'CREDITS.md'),
      `${CREDITS}- \`new-poster\`: photo by Someone on Unsplash\n`,
    );
    assert.deepEqual(problems, []);
  });

  it('let a removed file go without a credit', () => {
    const { problems } = check(entry(' D', 'photo/replays/gone/01.webp'));
    assert.deepEqual(problems, []);
  });
});
