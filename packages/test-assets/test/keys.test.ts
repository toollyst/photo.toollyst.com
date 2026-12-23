import { expect, test } from 'vitest';

import { keyShown } from '../src';

test('a key is a Mac’s symbols there, and Ctrl, Alt and Shift elsewhere', () => {
  expect(keyShown('⇧⌘B', 'darwin')).toBe('⇧⌘B');
  expect(keyShown('⇧⌘B', 'win32')).toBe('Ctrl+Shift+B');
  expect(keyShown('⌘←', 'linux')).toBe('Ctrl+←');
  expect(keyShown('⌥D', 'linux')).toBe('Alt+D');
  expect(keyShown('V', 'linux')).toBe('V');
});
