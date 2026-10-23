import { describe, expect, it } from 'vitest';

import {
  menuAccelerator,
  menuAccelerators,
  windowKey,
} from '../main/menu-keys';

describe('the menu bar’s keys', () => {
  it('are the keymap’s bindings as accelerators', () => {
    expect(menuAccelerator('mod+o')).toBe('CommandOrControl+O');
    expect(menuAccelerator('shift+mod+n')).toBe('Shift+CommandOrControl+N');
    expect(menuAccelerator('alt+shift+mod+k')).toBe(
      'Alt+Shift+CommandOrControl+K',
    );
    expect(menuAccelerator('mod+,')).toBe('CommandOrControl+,');
    expect(menuAccelerator('mod+=')).toBe('CommandOrControl+=');
    expect(menuAccelerator('alt+arrowleft')).toBe('Alt+Left');
    expect(menuAccelerator('mod+f5')).toBe('CommandOrControl+F5');
    expect(menuAccelerator('mod+space')).toBe('CommandOrControl+Space');
  });

  it('are none for nothing, or what is not a binding', () => {
    expect(menuAccelerator(null)).toBeUndefined();
    expect(menuAccelerator('')).toBeUndefined();
    expect(menuAccelerator('hyper+o')).toBeUndefined();
    expect(menuAccelerator('mod+ㅓ')).toBeUndefined();
  });

  it('change only the items the window sent', () => {
    const before = {
      'open-photos': 'CommandOrControl+O',
      'new-canvas': 'CommandOrControl+N',
      settings: 'CommandOrControl+,',
    };
    expect(
      menuAccelerators(
        { 'open-photos': 'shift+mod+o', settings: null },
        before,
      ),
    ).toEqual({
      'open-photos': 'Shift+CommandOrControl+O',
      'new-canvas': 'CommandOrControl+N',
      settings: undefined,
    });
    expect(menuAccelerators('nonsense', before)).toEqual(before);
    expect(menuAccelerators({ other: 'mod+q' }, before)).toEqual(before);
  });

  it('take Back and Forward from the keymap too (RT-110)', () => {
    expect(
      menuAccelerators(
        { back: 'mod+arrowleft', forward: 'shift+mod+]' },
        { back: undefined, forward: undefined },
      ),
    ).toEqual({
      back: 'CommandOrControl+Left',
      forward: 'Shift+CommandOrControl+]',
    });
  });

  it('show Back and Forward’s key but leave it to the window, so a text field keeps ⌘← (RT-110)', () => {
    for (const platform of ['win32', 'linux'] as const) {
      expect(windowKey('CommandOrControl+Left', platform)).toEqual({
        accelerator: 'CommandOrControl+Left',
        registerAccelerator: false,
      });
    }
    // A Mac's menu takes every key it shows.
    expect(windowKey('CommandOrControl+Left', 'darwin')).toEqual({});
    expect(windowKey(undefined, 'win32')).toEqual({});
  });
});
