import { describe, expect, test } from 'vitest';

import { loadsCode } from '../src/lib/sandbox';

describe('what a script may not do', () => {
  test('loads code with import(), in any spacing, or reads import.meta', () => {
    for (const code of [
      "await import('https://example.com/x.js')",
      'await import ("x")',
      'await import /* c */ ("x")',
      'await import // c\n("x")',
      'return import.meta.url',
      'const f = () => import(`x`)',
      // HTML-like comments hide it from a reader that knows only /* and //.
      'await import <!-- x\n("x")',
      'await import\n--> x\n("x")',
      // A string or a comment that seems to wrap it, with the code around.
      "const a = /'/; await import('x'); const b = /'/",
      "await import('x') // 'import'",
      "'a'; await import('x')",
      'await import("import")',
      // A spread, not a property.
      "return [...import('x')]",
    ]) {
      expect(loadsCode(code), code).toBe(true);
    }
  });

  test('names an import as a tool’s action, a property or in a longer word', () => {
    for (const code of [
      'await photo.variables({ action: "import", text: sheet })',
      "await photo.variables({ action: 'import' })",
      'await photo.importPhotos({ files })',
      'const imported = 3; return imported;',
      'return photo.import',
    ]) {
      expect(loadsCode(code), code).toBe(false);
    }
  });

  test('refuses the word in words or comments too, where it might hide the keyword', () => {
    for (const code of [
      "console.log('import the sheet first')",
      '// we import nothing\nreturn 1;',
    ]) {
      expect(loadsCode(code), code).toBe(true);
    }
  });
});
