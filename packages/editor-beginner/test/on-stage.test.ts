import { expect, test } from 'vitest';

/*
 * A view can be turned (docs/build/items/N-22.md): on the page the photo is
 * then the rectangle round it. What a hand does on the stage goes by
 * `boxOn` and `flatAt`, which say both as they are with the view upright.
 */
const files: Record<string, string> = {
  ...import.meta.glob('../src/features/*/ui/*stage*.tsx', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob('../src/shared/ui/stage/*.tsx', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob('../src/shared/lib/stage/*.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob('../src/widgets/beginner-stage/*/*.tsx', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  ...import.meta.glob('../src/widgets/beginner-stage/*/*.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
};

/** Where the page's own places are meant. */
const ON_THE_PAGE: Record<string, string> = {
  'drag-on-stage.ts': 'the sides of the stage a drag moves the photo along at',
  'show-whole.ts': 'the column, which never turns',
  'ruler.tsx': 'a ruler of a value, in the column',
  'handle-track.tsx': 'a track of a value',
  'beside-stage.tsx': 'the line between two stages',
};

test('on the stage a place is read as with the view upright', () => {
  expect(Object.keys(files).length).toBeGreaterThan(60);
  const wrong = Object.entries(files).flatMap(([path, text]) => {
    if (Object.keys(ON_THE_PAGE).some((name) => path.endsWith(`/${name}`))) {
      return [];
    }
    return text.split('\n').flatMap((line, at) =>
      /\.getBoundingClientRect\(\)/.test(line) ||
      // Where a loupe stands by the finger is of the screen.
      (/\.client[XY]\b/.test(line) && !/(left|top|client[XY]): /.test(line))
        ? [`${path.split('/src/')[1]}:${at + 1} ${line.trim()}`]
        : [],
    );
  });
  expect(wrong).toEqual([]);
});
