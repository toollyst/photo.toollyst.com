import {
  type HeldTool,
  putDown,
  registerTools,
  SELECT,
  takeTool,
} from '@photo/editor';
import { registerPlatform } from '@photo/editor/platform';
import { PencilIcon } from 'lucide-react';
import { beforeEach, describe, expect, test } from 'vitest';

import { layoutOf } from '../src/shared/lib/use-layout';

const kept = new Map<string, string>();
registerPlatform({
  settings: {
    get: (key: string) => kept.get(key) ?? null,
    set: (key: string, value: string) => void kept.set(key, value),
    remove: (key: string) => void kept.delete(key),
  },
} as unknown as Parameters<typeof registerPlatform>[0]);
const { columnShown, columnWidth, forgetShut, toggleColumn, useColumn } =
  await import('../src/shared/model/column');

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

const window = { innerWidth: 1280 };
Object.assign(globalThis, { window });

const shown = (tool: string) =>
  columnShown(useColumn.getState(), window.innerWidth, tool);

beforeEach(() => {
  window.innerWidth = 1280;
  registerTools([held(SELECT), held('crop', { Options: () => null })]);
  putDown('a');
  useColumn.setState({
    width: null,
    folded: false,
    foldedNarrow: true,
    forLayer: false,
    shutOn: null,
  });
});

describe('the layout, by the window’s size alone', () => {
  test.each([
    [390, 844, 'phone'],
    [360, 560, 'phone'],
    [820, 1180, 'upright'],
    [1180, 820, 'wide'],
    [1280, 800, 'wide'],
    [1024, 768, 'wide'],
    [800, 600, 'wide'],
    // Taller than wide, but too low for a column under the photo.
    [640, 700, 'wide'],
  ])('%i × %i is %s', (width, height, layout) => {
    expect(layoutOf(width, height)).toBe(layout);
  });
});

describe('the column’s width', () => {
  test('is the window’s own until it is dragged, and never past its ends', () => {
    expect(columnWidth(null, 1280)).toBe(320);
    expect(columnWidth(null, 1199)).toBe(280);
    expect(columnWidth(400, 1280)).toBe(400);
    expect(columnWidth(900, 1440)).toBe(480);
    expect(columnWidth(100, 1440)).toBe(280);
  });

  test('leaves the photo its least room first', () => {
    expect(columnWidth(480, 700)).toBe(352);
    expect(columnWidth(480, 640)).toBe(292);
  });
});

describe('the column folded', () => {
  test('opens for a tool with options, and folds as it is put down', () => {
    toggleColumn('a');
    expect(shown(SELECT)).toBe(false);
    expect(shown('crop')).toBe(true);
    expect(shown(SELECT)).toBe(false);
  });

  test('stays folded for the tool it was folded on, not for the next time', () => {
    toggleColumn('a');
    takeTool('a', 'crop');
    toggleColumn('a');
    expect(shown('crop')).toBe(false);
    putDown('a');
    forgetShut(SELECT);
    expect(shown('crop')).toBe(true);
    // What is kept is as the person left it.
    expect(useColumn.getState().folded).toBe(true);
  });

  test('opens for a layer added, until it is folded again', () => {
    toggleColumn('a');
    useColumn.setState({ forLayer: true });
    expect(shown(SELECT)).toBe(true);
    toggleColumn('a');
    expect(shown(SELECT)).toBe(false);
  });

  test('is how a narrow window starts, which keeps its own', () => {
    window.innerWidth = 760;
    expect(shown(SELECT)).toBe(false);
    toggleColumn('a');
    expect(shown(SELECT)).toBe(true);
    expect(useColumn.getState().folded).toBe(false);
  });
});
