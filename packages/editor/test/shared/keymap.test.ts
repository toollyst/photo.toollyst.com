import type { Platform, Settings } from '@photo/platform';
import { ImageIcon } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { historyStep } from '../../src/pages/studio/lib/history-keys';
import {
  bindingOf,
  formatBinding,
  keyCommand,
  keyHolder,
  keyLabel,
  keyReleases,
  normalizeBinding,
  resetAllBindings,
  resetBinding,
  setBinding,
  startKeymap,
  takeBinding,
  useKeymap,
} from '../../src/shared/keymap';
import {
  commandFor,
  matchBinding,
  parseBinding,
} from '../../src/shared/keymap/lib/binding';
import { definePanel, registerPanels } from '../../src/shared/panels';
import { registerPlatform } from '../../src/shared/platform';

/** A key press as a KeyboardEvent carries it. */
const press = (
  key: string,
  mods: Partial<{
    meta: boolean;
    ctrl: boolean;
    alt: boolean;
    shift: boolean;
    code: string;
  }> = {},
) => ({
  key,
  code: mods.code,
  metaKey: !!mods.meta,
  ctrlKey: !!mods.ctrl,
  altKey: !!mods.alt,
  shiftKey: !!mods.shift,
});

describe('bindings', () => {
  it('have one form, modifiers in the Mac’s order', () => {
    expect(normalizeBinding('Shift+Mod+G')).toBe('shift+mod+g');
    expect(normalizeBinding('mod+shift+g')).toBe('shift+mod+g');
    expect(normalizeBinding('cmd+alt+shift+k')).toBe('alt+shift+mod+k');
    expect(normalizeBinding('Ctrl+J')).toBe('mod+j');
    expect(normalizeBinding('mod++')).toBe('mod+=');
    expect(normalizeBinding('+')).toBe('=');
    expect(normalizeBinding('Space')).toBe('space');
    expect(normalizeBinding(' ')).toBeNull();
    expect(normalizeBinding('[')).toBe('[');
    expect(normalizeBinding('ArrowLeft')).toBe('arrowleft');
    expect(normalizeBinding('mod+mod+j')).toBeNull();
    expect(normalizeBinding('hyper+j')).toBeNull();
    expect(normalizeBinding('mod+shift')).toBeNull();
    expect(normalizeBinding('')).toBeNull();
  });

  it('are read from a press, by character or by the key where the character says nothing', () => {
    expect(bindingOf(press('J', { meta: true, shift: true }))).toBe(
      'shift+mod+j',
    );
    expect(bindingOf(press('j', { ctrl: true }))).toBe('mod+j');
    // ⇧[ types {, ⇧= types +: still the key under it.
    expect(bindingOf(press('{', { shift: true }))).toBe('shift+[');
    expect(bindingOf(press('+', { meta: true, shift: true }))).toBe(
      'shift+mod+=',
    );
    expect(bindingOf(press(' '))).toBe('space');
    expect(bindingOf(press('Backspace'))).toBe('backspace');
    // ⌥] on a Mac types ‘; an input method types ㅓ for J.
    expect(bindingOf(press('‘', { alt: true, code: 'BracketRight' }))).toBe(
      'alt+]',
    );
    expect(bindingOf(press('ㅓ', { meta: true, code: 'KeyJ' }))).toBe('mod+j');
    expect(bindingOf(press('Process', { code: 'KeyT' }))).toBe('t');
    expect(bindingOf(press('Dead'))).toBeNull();
    // Only modifiers: nothing yet.
    expect(bindingOf(press('Shift', { shift: true }))).toBeNull();
    expect(bindingOf(press('Meta', { meta: true }))).toBeNull();
  });

  it('take a press exactly, or loosely when it only adds Shift', () => {
    expect(matchBinding('mod+j', press('j', { meta: true }))).toBe('exact');
    expect(matchBinding('mod+j', press('j', { ctrl: true }))).toBe('exact');
    expect(matchBinding('mod+j', press('J', { meta: true, shift: true }))).toBe(
      'loose',
    );
    expect(matchBinding('shift+mod+g', press('g', { meta: true }))).toBeNull();
    expect(matchBinding('mod+j', press('j'))).toBeNull();
    expect(matchBinding('mod+j', press('j', { meta: true, alt: true }))).toBe(
      null,
    );
    expect(matchBinding('[', press('{', { shift: true }))).toBe('loose');
    expect(matchBinding('mod+=', press('+', { meta: true }))).toBe('exact');
  });

  it('resolve a press to the command bound exactly before a loose one', () => {
    const commands = [
      { id: 'undo', keys: ['mod+z'] },
      { id: 'redo', keys: ['shift+mod+z', 'mod+y'] },
      { id: 'duplicate', keys: ['mod+j'] },
    ];
    expect(commandFor(commands, press('z', { meta: true }))).toBe('undo');
    expect(commandFor(commands, press('Z', { meta: true, shift: true }))).toBe(
      'redo',
    );
    expect(commandFor(commands, press('y', { ctrl: true }))).toBe('redo');
    expect(commandFor(commands, press('J', { meta: true, shift: true }))).toBe(
      'duplicate',
    );
    expect(commandFor(commands, press('k', { meta: true }))).toBeNull();
    expect(commandFor(commands, press('Meta', { meta: true }))).toBeNull();
  });

  it('show as the device writes keys', () => {
    expect(formatBinding('shift+mod+g', true)).toBe('⇧⌘G');
    expect(formatBinding('shift+mod+g', false)).toBe('Ctrl+Shift+G');
    expect(formatBinding('alt+]', true)).toBe('⌥]');
    expect(formatBinding('alt+]', false)).toBe('Alt+]');
    expect(formatBinding('mod+=', true)).toBe('⌘+');
    expect(formatBinding('mod+-', true)).toBe('⌘−');
    expect(formatBinding('backspace', true)).toBe('⌫');
    expect(formatBinding('backspace', false)).toBe('Backspace');
    expect(formatBinding('space', true)).toBe('Space');
    expect(formatBinding('arrowleft', false)).toBe('←');
    expect(formatBinding('v', true)).toBe('V');
    expect(formatBinding('f5', false)).toBe('F5');
    expect(parseBinding('mod+,')).toEqual({
      key: ',',
      mod: true,
      alt: false,
      shift: false,
    });
  });
});

/** Reads the device's bindings; keys shown as on a Mac, whatever runs the test. */
function start() {
  const stop = startKeymap();
  useKeymap.setState({ apple: true });
  return stop;
}

describe('the keymap', () => {
  let kept: Map<string, string>;
  let refuse = false;
  const shown: unknown[] = [];

  beforeEach(() => {
    kept = new Map();
    refuse = false;
    shown.length = 0;
    const settings: Settings = {
      get: (key) => {
        if (refuse) throw new Error('blocked');
        return kept.get(key) ?? null;
      },
      set: (key, value) => {
        if (refuse) throw new Error('blocked');
        kept.set(key, value);
      },
      remove: (key) => {
        if (refuse) throw new Error('blocked');
        kept.delete(key);
      },
    };
    registerPlatform({
      settings,
      menu: {
        listen: () => () => {},
        showKeys: (keys: unknown) => shown.push(keys),
      },
    } as unknown as Platform);
    registerPanels([
      definePanel({
        id: 'editor',
        title: 'Editor',
        icon: ImageIcon,
        places: {},
        keys: [
          {
            name: 'Layers',
            keys: [
              { id: 'layer.duplicate', what: 'Duplicate', keys: ['mod+j'] },
              { id: 'layer.lock', what: 'Lock', keys: ['/'] },
              { id: 'tool.adjust', what: 'Adjust', keys: [] },
              {
                what: 'Move by 1 px',
                keys: ['arrowleft', 'arrowright'],
              },
            ],
          },
          {
            name: 'View',
            keys: [{ id: 'view.hand', what: 'Hand', keys: ['space'] }],
          },
        ],
      }),
    ]);
    useKeymap.setState({ changed: {}, apple: true });
  });

  afterEach(() => registerPanels([]));

  it('answers the panels’ keys and the photo’s own by default', () => {
    expect(keyCommand(press('j', { meta: true }))).toBe('layer.duplicate');
    expect(keyCommand(press('z', { meta: true }))).toBe('photo.undo');
    expect(keyCommand(press('Z', { meta: true, shift: true }))).toBe(
      'photo.redo',
    );
    expect(keyCommand(press('o', { meta: true }))).toBe('photo.open');
    // The app menu has Settings: its key is a command.
    expect(keyCommand(press(',', { meta: true }))).toBe('app.settings');
    // A fixed row is no command.
    expect(keyCommand(press('ArrowLeft'))).toBeNull();
    expect(keyLabel('layer.duplicate')).toBe('⌘J');
    expect(keyLabel('tool.adjust')).toBeUndefined();
    expect(keyReleases(press(' '), 'view.hand')).toBe(true);
    expect(keyReleases(press('h'), 'view.hand')).toBe(false);
  });

  it('goes Back and Forward by their keys, but not from a text field (RT-110)', () => {
    const left = press('ArrowLeft', { meta: true });
    const right = press('ArrowRight', { meta: true });
    const free = { typing: false, modal: false };
    expect(historyStep(left, free)).toBe('back');
    expect(historyStep(right, free)).toBe('forward');
    // ⌘← is the line's start in a text field, and a dialog keeps its keys.
    expect(historyStep(left, { typing: true, modal: false })).toBeNull();
    expect(historyStep(right, { typing: false, modal: true })).toBeNull();
    expect(historyStep(press('ArrowLeft'), free)).toBeNull();
    // The person's own key.
    setBinding('app.back', ['shift+mod+b']);
    expect(historyStep(left, free)).toBeNull();
    expect(historyStep(press('B', { meta: true, shift: true }), free)).toBe(
      'back',
    );
  });

  it('binds a command again, keeps it, and resets it', () => {
    setBinding('layer.duplicate', ['shift+mod+d']);
    expect(keyCommand(press('j', { meta: true }))).toBeNull();
    expect(keyCommand(press('D', { meta: true, shift: true }))).toBe(
      'layer.duplicate',
    );
    expect(keyLabel('layer.duplicate')).toBe('⇧⌘D');
    expect(JSON.parse(kept.get('toollyst:keymap') ?? '')).toEqual({
      'layer.duplicate': ['shift+mod+d'],
    });

    // Back from the device, as the next visit reads it.
    useKeymap.setState({ changed: {} });
    start()();
    expect(keyLabel('layer.duplicate')).toBe('⇧⌘D');

    resetBinding('layer.duplicate');
    expect(keyLabel('layer.duplicate')).toBe('⌘J');
    expect(kept.has('toollyst:keymap')).toBe(false);

    // A command with no key gets one; one bound to its defaults is not kept.
    setBinding('tool.adjust', ['a']);
    expect(keyCommand(press('a'))).toBe('tool.adjust');
    setBinding('layer.lock', ['/']);
    expect(useKeymap.getState().changed).toEqual({ 'tool.adjust': ['a'] });
    resetAllBindings();
    expect(useKeymap.getState().changed).toEqual({});
  });

  it('clears a binding: no key does it', () => {
    setBinding('layer.lock', []);
    expect(keyCommand(press('/'))).toBeNull();
    expect(keyLabel('layer.lock')).toBeUndefined();
  });

  it('finds who holds a key, and takes it from them', () => {
    expect(keyHolder('mod+j')?.id).toBe('layer.duplicate');
    expect(keyHolder('mod+j', 'layer.duplicate')).toBeNull();
    expect(keyHolder('arrowleft')?.what).toBe('Move by 1 px');
    expect(keyHolder('mod+k')).toBeNull();

    takeBinding('layer.lock', 'mod+j');
    expect(keyCommand(press('j', { meta: true }))).toBe('layer.lock');
    expect(keyLabel('layer.duplicate')).toBeUndefined();
    // Redo has two; taking one leaves the other.
    takeBinding('layer.lock', 'mod+y');
    expect(keyLabel('photo.redo')).toBe('⇧⌘Z');
  });

  it('falls back to the defaults when the device refuses, and still binds for the visit', () => {
    kept.set('toollyst:keymap', '{"layer.duplicate":["mod+e"]}');
    refuse = true;
    start()();
    expect(keyLabel('layer.duplicate')).toBe('⌘J');
    setBinding('layer.duplicate', ['mod+e']);
    expect(keyLabel('layer.duplicate')).toBe('⌘E');
  });

  it('drops what is not a binding from the device', () => {
    kept.set(
      'toollyst:keymap',
      '{"layer.duplicate":["mod+e","hyper+q",3],"layer.lock":"x"}',
    );
    start()();
    expect(useKeymap.getState().changed).toEqual({
      'layer.duplicate': ['mod+e'],
    });
    kept.set('toollyst:keymap', 'not json');
    start()();
    expect(useKeymap.getState().changed).toEqual({});
  });

  it('gives the app menu its keys, with ⌘ or ⌥ only', () => {
    const stop = start();
    expect(shown.at(-1)).toEqual({
      'open-photos': 'mod+o',
      'new-canvas': 'mod+n',
      settings: 'mod+,',
      // The panel with the photo's own has it; none is here.
      'select-all': null,
      back: 'mod+arrowleft',
      forward: 'mod+arrowright',
    });
    setBinding('photo.open', ['o']);
    expect(shown.at(-1)).toMatchObject({ 'open-photos': null });
    setBinding('photo.new-canvas', ['alt+n']);
    expect(shown.at(-1)).toMatchObject({ 'new-canvas': 'alt+n' });
    // Back and Forward (RT-110): the person's own keys reach the menu too.
    setBinding('app.back', ['shift+mod+b']);
    expect(shown.at(-1)).toMatchObject({ back: 'shift+mod+b' });
    stop();
  });
});
