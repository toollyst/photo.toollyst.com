import { expect, test } from 'vitest';

type Sources = Record<string, string>;
declare global {
  interface ImportMeta {
    glob: (pattern: string, options: object) => Sources;
  }
}
/**
 * Every source of the package, by its path. Said just so (no cast before
 * `.glob`), Vitest sees that it is of other files and doesn't keep it as it
 * was before one of them moved.
 */
const sources = import.meta.glob('../src/**/*.{ts,tsx}', {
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
 * same way with nothing more to write. What is selected of the photo has
 * keys for its features (⌘A, ⌘D, ⇧⌘I) and tiles in a phone's row: they
 * press them the same way.
 */
test('every feature’s button is drawn in one place, and pressed one way', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(80);
  const features = 'widgets/column/ui/features.tsx';
  expect(using(/data-feature/)).toEqual([features]);
  expect(using(/pressFeature\(/).sort()).toEqual([
    'features/area-tools/ui/area-options.tsx',
    'features/area-tools/ui/change-buttons.tsx',
    // What their forms ask for, done.
    'features/area-work/model/ways.ts',
    // As path, in the line the pen has now.
    'features/area-work/model/works.ts',
    'features/area-work/ui/stroke-form.tsx',
    'features/artboard-tool/ui/canvas-size-form.tsx',
    'features/artboard-tool/ui/trim-marks-form.tsx',
    'features/gradient-tool/ui/mesh-form.tsx',
    'features/path-forms/ui/offset-form.tsx',
    'features/path-forms/ui/simplify-form.tsx',
    'features/path-forms/ui/stroke-path-form.tsx',
    'features/patterns/model/make.ts',
    'pages/beginner-editor/lib/use-editor-keys.ts',
    // Auto and auto white balance.
    'pages/beginner-editor/model/key-runs.ts',
    // By its name, wherever that stands.
    'shared/lib/feature-press.ts',
    features,
  ]);
  expect(using(/runFeature\(/)).toEqual([]);
});
