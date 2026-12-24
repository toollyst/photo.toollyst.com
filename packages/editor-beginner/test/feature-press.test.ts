import { expect, test } from 'vitest';

type Sources = Record<string, string>;
/** Every source of the package, by its path. */
const sources = (
  import.meta as unknown as {
    glob: (pattern: string, options: object) => Sources;
  }
).glob('../src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const using = (word: RegExp) =>
  Object.entries(sources)
    .filter(([, text]) => word.test(text))
    .map(([path]) => path.replace('../src/', ''));

/*
 * A feature pressed by name goes one way, which says how it went once:
 * `pressFeature` (its own tests are the editor's), from the one place that
 * draws the features' buttons. So a feature turned on later is pressed the
 * same way with nothing more to write.
 */
test('every feature’s button is drawn, and pressed, in one place', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(80);
  const features = 'widgets/column/ui/features.tsx';
  expect(using(/data-feature/)).toEqual([features]);
  expect(using(/pressFeature\(/)).toEqual([features]);
  // Camera RAW alone is run from the Add sheet, whose tile waits for it.
  expect(using(/runFeature\(/)).toEqual([
    'features/add-items/model/camera-raw.ts',
  ]);
});
