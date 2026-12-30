import { describe, expect, it } from 'vitest';

import { lineKey, menuItems, sameLines } from '../main/menu-items';

const item = (id: string, enabled = true, key: string | null = null) => ({
  id,
  label: id,
  key,
  enabled,
});

describe('what the editor puts in the menus', () => {
  it('is taken as it is, its keys as accelerators', () => {
    expect(
      menuItems([
        { menu: 'layer', groups: [[item('group', true, 'mod+g')], []] },
      ]),
    ).toEqual({
      layer: [
        [
          {
            id: 'group',
            label: 'group',
            enabled: true,
            key: 'CommandOrControl+G',
          },
        ],
      ],
    });
  });

  it('is nothing where it isn’t a menu’s', () => {
    expect(menuItems('nonsense')).toEqual({});
    expect(menuItems([null, { menu: 'app', groups: [[item('x')]] }])).toEqual(
      {},
    );
    expect(
      menuItems([
        { menu: 'edit', groups: [[{ id: 3, label: 'x' }, { id: 'x' }], 'no'] },
      ]),
    ).toEqual({ edit: [] });
  });

  it('is the same menu when only what can be done now differs', () => {
    const at = (enabled: boolean, label = 'Group') =>
      menuItems([
        { menu: 'layer', groups: [[{ ...item('g', enabled), label }]] },
      ]);
    expect(sameLines(at(true), at(false))).toBe(true);
    expect(sameLines(at(true), at(true, 'Ungroup'))).toBe(false);
  });

  it('shows a key without taking it, and on a Mac takes only one with ⌘ or ⌥', () => {
    expect(lineKey('CommandOrControl+G', 'win32')).toEqual({
      accelerator: 'CommandOrControl+G',
      registerAccelerator: false,
    });
    expect(lineKey('Y', 'linux')).toEqual({
      accelerator: 'Y',
      registerAccelerator: false,
    });
    expect(lineKey('Shift+CommandOrControl+G', 'darwin')).toEqual({
      accelerator: 'Shift+CommandOrControl+G',
    });
    expect(lineKey('Shift+R', 'darwin')).toEqual({});
    expect(lineKey(undefined, 'win32')).toEqual({});
  });
});
