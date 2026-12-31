import {
  type AnyTool,
  type FormValues,
  fieldSpec,
  isFieldVisible,
  materialize,
} from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  groupedKinds,
  hiddenSettings,
  layerTools,
  settingGroups,
} from '../src';

const kindOf = (tool: AnyTool) => tool.id.slice('layer:'.length);

/** Which of these settings show with these values. */
function shown(tool: AnyTool, keys: readonly string[], values: FormValues) {
  const layers = materialize(tool, { toolId: tool.id, values });
  return keys.filter((key) => isFieldVisible(tool, key, values, layers));
}

/** No value set, then each option of each select and switch on its own. */
function cases(tool: AnyTool): FormValues[] {
  const one = Object.keys(tool.fields).flatMap((key): FormValues[] => {
    const spec = fieldSpec(tool, key);
    if (spec.type === 'boolean') return [{ [key]: !spec.default }];
    if (spec.type !== 'select') return [];
    return spec.options
      .filter((option) => option.value !== spec.default)
      .map((option) => ({ [key]: option.value }));
  });
  return [{}, ...one];
}

const own = (kind: string) =>
  settingGroups(kind)
    .filter((group) => group.own)
    .flatMap((group) => group.keys);

describe.each(layerTools.map((tool) => [kindOf(tool), tool] as const))(
  '%s',
  (kind, tool) => {
    test('has every setting in one group, once, or says it is hidden', () => {
      const keys = settingGroups(kind).flatMap((group) => group.keys);
      expect([...keys, ...hiddenSettings(kind)].sort()).toEqual(
        Object.keys(tool.fields).sort(),
      );
    });

    test('shortens only the names of its own settings', () => {
      for (const group of settingGroups(kind)) {
        for (const [key, name] of Object.entries(group.names ?? {})) {
          expect(group.keys).toContain(key);
          expect(group.label).toBeTruthy();
          // What is left out is what the group says.
          expect(fieldSpec(tool, key).label.toLowerCase()).toContain(
            name.toLowerCase(),
          );
        }
      }
    });

    if (groupedKinds.includes(kind)) {
      test('shows a few settings on top: 1–6, and 8 at most with one option changed', () => {
        const [top] = settingGroups(kind);
        const [first, ...changed] = cases(tool).map(
          (values) => shown(tool, top.keys, values).length,
        );
        expect(first).toBeGreaterThanOrEqual(1);
        expect(first).toBeLessThanOrEqual(6);
        expect(Math.max(...changed)).toBeLessThanOrEqual(8);
      });
    } else {
      test('has at most 8 settings of its own, or says its groups', () => {
        const most = Math.max(
          ...cases(tool).map((values) => shown(tool, own(kind), values).length),
        );
        expect(most).toBeLessThanOrEqual(8);
      });
    }
  },
);

test('orders the groups: its own, then where it is, how it blends, its area, mask and style', () => {
  const labels = (kind: string) =>
    settingGroups(kind).map((group) => group.label);
  expect(labels('shape')).toEqual([
    undefined,
    'Corners',
    'Fill',
    'Outline',
    'Brush',
    'Appearance and effects',
    'Warp',
    '3D',
    'Text wrap',
    'Placement',
    'Blend',
    'Mask',
  ]);
  expect(labels('blur').slice(-2)).toEqual(['Blend', 'Area']);
  expect(labels('board').slice(-2)).toEqual(['Mask', 'Style']);
  expect(labels('selective-color')[0]).toBe('Reds');
});

test('hides a RAW’s camera data, which its file gives, and another picture’s pixels put on it, all of what a crop cut some off, how finely what moves a picture is drawn, and nothing else', () => {
  expect(
    layerTools.flatMap((tool) => hiddenSettings(kindOf(tool))).sort(),
  ).toEqual([
    'asset',
    'lies',
    'linear',
    'sharp',
    'sharp',
    'sharp',
    'whole',
    'wholeOf',
  ]);
  expect(settingGroups('raw')[0].keys).toEqual([
    'auto',
    'exposure',
    'highlights',
    'temperature',
    'tint',
  ]);
});
