import type { Platform } from '@photo/platform';
import { PencilIcon } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { keyCommand, keyGroups } from '../../src/shared/keymap';
import { registerPlatform } from '../../src/shared/platform';
import {
  addPiece,
  backOf,
  dropPieces,
  finishPieces,
  type HeldTool,
  heldTool,
  putDown,
  redoPiece,
  registerTools,
  SELECT,
  selectionChanged,
  takeTool,
  toggleTool,
  toolOfCommand,
  undoPiece,
  useTools,
} from '../../src/shared/tools';

const told: string[] = [];
const tell = (what: string) => (photoId: string) => {
  told.push(`${what} ${photoId}`);
};

const held = (id: string, more: Partial<HeldTool> = {}): HeldTool => ({
  kind: 'held',
  id,
  name: id,
  group: 'draw',
  icon: PencilIcon,
  keys: [],
  on: 'photo',
  onTake: tell(`take ${id}`),
  onPutDown: tell(`down ${id}`),
  ...more,
});

const pieces = (photoId: string) =>
  useTools.getState().hands[photoId]?.pieces ?? [];

beforeEach(() => {
  told.length = 0;
  useTools.setState({
    hands: {},
    backs: {},
    lent: null,
    dragging: false,
    last: {},
  });
  registerTools([
    held(SELECT, { onTake: undefined, group: 'select' }),
    held('pencil', { keys: ['p'] }),
    held('erase', {
      group: 'retouch',
      finish: (photoId, done) => told.push(`finish ${photoId} ${done.join()}`),
    }),
    held('crop', { group: 'crop', stays: () => false }),
    held('outline', {
      group: 'area',
      keeps: true,
      ready: (_, done) => done.length > 2,
      finish: (photoId, done) => told.push(`close ${photoId} ${done.join()}`),
    }),
    {
      kind: 'once',
      id: 'text',
      name: 'Text',
      group: 'type',
      icon: PencilIcon,
      keys: ['t'],
      run: tell('text'),
    },
  ]);
});
afterEach(() => registerTools([]));

describe('the tool in hand', () => {
  it('is one at a time, Select when none is', () => {
    expect(heldTool('a')).toBe(SELECT);
    takeTool('a', 'pencil');
    takeTool('a', 'crop');
    expect(heldTool('a')).toBe('crop');
    expect(told).toEqual(['take pencil a', 'down pencil a', 'take crop a']);
    toggleTool('a', 'crop');
    expect(heldTool('a')).toBe(SELECT);
    expect(useTools.getState().last).toEqual({ draw: 'pencil', crop: 'crop' });
  });

  it('is each photo’s own, with what waits on it', () => {
    takeTool('a', 'erase');
    addPiece('a', 1);
    expect(heldTool('b')).toBe(SELECT);
    takeTool('b', 'pencil');
    expect(pieces('b')).toEqual([]);
    expect(heldTool('a')).toBe('erase');
    expect(pieces('a')).toEqual([1]);
  });

  it('finishes what waits when another is taken, even one that acts once', () => {
    takeTool('a', 'erase');
    addPiece('a', 1);
    addPiece('a', 2);
    takeTool('a', 'text');
    expect(told.slice(1)).toEqual(['finish a 1,2', 'down erase a', 'text a']);
    expect(heldTool('a')).toBe(SELECT);
    takeTool('a', 'erase');
    addPiece('a', 3);
    putDown('a', { drop: true });
    expect(told).not.toContain('finish a 3');
  });

  it('takes back and brings back what waits before the photo’s own undo', () => {
    takeTool('a', 'erase');
    addPiece('a', 1);
    addPiece('a', 2);
    expect(undoPiece('a')).toBe(true);
    expect(pieces('a')).toEqual([1]);
    expect(redoPiece('a')).toBe(true);
    expect(pieces('a')).toEqual([1, 2]);
    expect(redoPiece('a')).toBe(false);
    undoPiece('a');
    undoPiece('a');
    // Nothing left: the photo's undo, and what was taken back is gone.
    expect(undoPiece('a')).toBe(false);
    expect(redoPiece('a')).toBe(false);
  });

  it('that keeps its pieces finishes with the tool in hand, once there is enough', () => {
    takeTool('a', 'outline');
    addPiece('a', 1);
    addPiece('a', 2);
    expect(finishPieces('a')).toBe(false);
    expect(pieces('a')).toEqual([1, 2]);
    addPiece('a', 3);
    expect(finishPieces('a')).toBe(true);
    expect(told).toContain('close a 1,2,3');
    expect(heldTool('a')).toBe('outline');
    expect(pieces('a')).toEqual([]);
    // Nothing waits: it is not finished again. A brush never is this way.
    expect(finishPieces('a')).toBe(false);
    takeTool('a', 'erase');
    addPiece('a', 1);
    expect(finishPieces('a')).toBe(false);
  });

  it('that keeps its pieces gives back what was dropped, or was not enough, and no other tool does', () => {
    takeTool('a', 'outline');
    addPiece('a', 1);
    dropPieces('a');
    expect(backOf('a')).toEqual({ tool: 'outline', pieces: [1], key: null });
    addPiece('a', 2);
    // Another tool: two are no outline, so they are dropped, not finished.
    addPiece('a', 3);
    takeTool('a', 'pencil');
    expect(backOf('a')?.pieces).toEqual([2, 3]);
    expect(told.some((each) => each.startsWith('close'))).toBe(false);
    takeTool('b', 'erase');
    addPiece('b', 1);
    dropPieces('b');
    expect(backOf('b')).toBeUndefined();
  });

  it('is put down when what is selected is not its own', () => {
    takeTool('a', 'pencil');
    selectionChanged('a');
    expect(heldTool('a')).toBe('pencil');
    takeTool('a', 'crop');
    selectionChanged('a');
    expect(heldTool('a')).toBe(SELECT);
  });
});

describe('a tool’s key', () => {
  it('is in the keymap for being registered', () => {
    registerPlatform({} as Platform);
    const rows = keyGroups().find((group) => group.name === 'Tools')?.keys;
    expect(rows?.map((row) => row.id)).toEqual([
      'tool.select',
      'tool.pencil',
      'tool.erase',
      'tool.crop',
      'tool.outline',
      'tool.text',
    ]);
    const command = keyCommand({
      key: 'p',
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
    });
    expect(toolOfCommand(command)?.id).toBe('pencil');
  });
});
