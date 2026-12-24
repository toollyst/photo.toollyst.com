import {
  type HeldTool,
  registerTools,
  SELECT,
  type ToolGroup,
} from '@photo/editor';
import { PencilIcon } from 'lucide-react';
import { beforeEach, expect, test } from 'vitest';

import { dockGroups, toolsInOrder } from '../src/shared/lib/tool-order';

const held = (id: string, group: ToolGroup): HeldTool => ({
  kind: 'held',
  id,
  name: id,
  group,
  icon: PencilIcon,
  keys: [],
  on: 'photo',
});

beforeEach(() =>
  registerTools([
    held('crop', 'crop'),
    held('brush', 'draw'),
    held(SELECT, 'select'),
    held('erase', 'retouch'),
    held('pen', 'draw'),
    held('hand', 'select'),
    held('dropper', 'color'),
  ]),
);

const dock = (last = {}) =>
  dockGroups(last).map((group) => group.map(({ id }) => id));

test('the dock has all that points, and of what makes the last in hand', () => {
  expect(dock()).toEqual([[SELECT, 'hand'], ['brush']]);
  expect(dock({ draw: 'pen' })).toEqual([[SELECT, 'hand'], ['pen']]);
});

test('every tool is listed once, as their tiles stand, those without one last', () => {
  expect(toolsInOrder().map(({ id }) => id)).toEqual([
    SELECT,
    'hand',
    'brush',
    'pen',
    'erase',
    'crop',
    'dropper',
  ]);
});
