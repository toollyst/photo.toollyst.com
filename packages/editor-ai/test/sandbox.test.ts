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
    ]) {
      expect(loadsCode(code), code).toBe(true);
    }
  });

  test('names an import, as a tool’s action or in words', () => {
    for (const code of [
      'await photo.variables({ action: "import", text: sheet })',
      "console.log('import the sheet first')",
      'const imported = 3; return imported;',
      '// we import nothing\nreturn 1;',
    ]) {
      expect(loadsCode(code), code).toBe(false);
    }
  });
});
