import { posix, win32 } from 'node:path';
import { describe, expect, it } from 'vitest';

import { absolutePath, insidePath } from '../electron/agent-paths';

describe('on a Mac', () => {
  const mac = { home: '/Users/me', paths: posix };

  it('starts ~/ at home and refuses a relative path', () => {
    expect(absolutePath('~', mac)).toBe('/Users/me');
    expect(absolutePath('~/Pictures/a.jpg', mac)).toBe(
      '/Users/me/Pictures/a.jpg',
    );
    expect(absolutePath('/tmp/a.jpg', mac)).toBe('/tmp/a.jpg');
    expect(() => absolutePath('Pictures/a.jpg', mac)).toThrow(/full path/);
    // A backslash is part of a Mac file name, not a separator.
    expect(() => absolutePath('~\\Pictures', mac)).toThrow(/full path/);
  });

  it('tells a folder apart by case and by whole names', () => {
    expect(insidePath('/Users/me/Pictures', '/Users/me/Pictures', posix)).toBe(
      true,
    );
    expect(
      insidePath('/Users/me/Pictures/a.jpg', '/Users/me/Pictures', posix),
    ).toBe(true);
    expect(
      insidePath('/Users/me/pictures/a.jpg', '/Users/me/Pictures', posix),
    ).toBe(false);
    expect(
      insidePath('/Users/me/Pictures2/a.jpg', '/Users/me/Pictures', posix),
    ).toBe(false);
    expect(insidePath('/a.jpg', '/', posix)).toBe(true);
  });
});

describe('on Windows', () => {
  const pc = { home: 'C:\\Users\\me', paths: win32 };

  it('starts ~\\ and ~/ at home and refuses a relative path', () => {
    expect(absolutePath('~\\Pictures\\a.jpg', pc)).toBe(
      'C:\\Users\\me\\Pictures\\a.jpg',
    );
    expect(absolutePath('~/Pictures/a.jpg', pc)).toBe(
      'C:\\Users\\me\\Pictures\\a.jpg',
    );
    expect(absolutePath('~', pc)).toBe('C:\\Users\\me');
    expect(absolutePath('D:\\Photos\\a.jpg', pc)).toBe('D:\\Photos\\a.jpg');
    expect(() => absolutePath('Photos\\a.jpg', pc)).toThrow(/full path/);
  });

  it('finds a file in a folder whatever the case', () => {
    expect(
      insidePath(
        'c:\\users\\me\\pictures\\a.jpg',
        'C:\\Users\\me\\Pictures',
        win32,
      ),
    ).toBe(true);
    expect(
      insidePath('C:\\USERS\\ME\\PICTURES', 'C:\\Users\\me\\Pictures', win32),
    ).toBe(true);
    expect(
      insidePath(
        'C:\\Users\\me\\Pictures2\\a.jpg',
        'C:\\Users\\me\\Pictures',
        win32,
      ),
    ).toBe(false);
    expect(insidePath('D:\\a.jpg', 'd:\\', win32)).toBe(true);
  });
});
