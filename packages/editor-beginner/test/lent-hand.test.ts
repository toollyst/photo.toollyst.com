import {
  addPiece,
  type HeldTool,
  heldTool,
  putDown,
  registerTools,
  SELECT,
  takeTool,
  useTools,
} from '@photo/editor';
import { PencilIcon } from 'lucide-react';
import { beforeEach, expect, test } from 'vitest';

import {
  giveHandBack,
  holdHand,
  letHandGo,
  pointsGone,
  pressHand,
} from '../src/shared/lib/stage/lent-hand';

/* The hand lent over an outline that isn't closed yet: its tool and points stay. */

const held = (id: string, more: Partial<HeldTool> = {}): HeldTool => ({
  kind: 'held',
  id,
  name: id,
  group: 'draw',
  icon: PencilIcon,
  keys: [],
  on: 'photo',
  ...more,
});
const lent = () => useTools.getState().lent;

beforeEach(() => {
  registerTools([
    held(SELECT),
    held('hand'),
    held('polygon', { keeps: true, group: 'area' }),
    held('erase'),
  ]);
  putDown('a');
  giveHandBack();
});

test('its tile is lent while points wait, and pressed again gives the tool back', () => {
  takeTool('a', 'polygon');
  // Nothing waits: it is taken as any tool is.
  expect(pressHand('a')).toBe(false);
  addPiece('a', 1);
  expect(pressHand('a')).toBe(true);
  expect([lent(), heldTool('a')]).toEqual(['hand', 'polygon']);
  // The window left, or Space let go of, gives back only what a key lent.
  letHandGo();
  expect(lent()).toBe('hand');
  expect(pressHand('a')).toBe(true);
  expect(lent()).toBeNull();
  expect(useTools.getState().hands.a?.pieces).toEqual([1]);
});

test('it is not lent over a tool whose strokes are finished as another is taken', () => {
  takeTool('a', 'erase');
  addPiece('a', 1);
  expect(pressHand('a')).toBe(false);
});

test('a key lends it for as long as it is held', () => {
  takeTool('a', 'polygon');
  holdHand();
  holdHand();
  expect(lent()).toBe('hand');
  letHandGo();
  expect(lent()).toBeNull();
});

test('the points closed or dropped, the tile’s goes back; a key’s stays until it is let go of', () => {
  takeTool('a', 'polygon');
  addPiece('a', 1);
  pressHand('a');
  pointsGone();
  expect(lent()).toBeNull();
  holdHand();
  pointsGone();
  expect(lent()).toBe('hand');
  letHandGo();
  expect(lent()).toBeNull();
});
