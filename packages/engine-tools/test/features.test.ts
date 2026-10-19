import { describe, expect, test } from 'vitest';

import {
  FEATURE_GROUPS,
  type FeatureTarget,
  features,
  featuresOn,
  getTool,
  listedTools,
} from '../src';

describe('the feature catalog', () => {
  test('holds every listed tool once, as a tool on the photo', () => {
    for (const tool of listedTools) {
      const found = features.filter(
        (each) => each.use.kind === 'tool' && each.use.toolId === tool.id,
      );
      expect(found, tool.id).toHaveLength(1);
      expect(['photo', 'photos'], tool.id).toContain(found[0]?.on);
    }
  });

  test('gives each feature its own id, and a tool that exists', () => {
    expect(new Set(features.map((each) => each.id)).size).toBe(features.length);
    for (const each of features) {
      if (each.use.kind === 'tool') {
        expect(getTool(each.use.toolId), each.id).toBeDefined();
      }
    }
  });

  test('puts each feature in a group of its own target, and no group is empty', () => {
    for (const each of features) {
      const group = FEATURE_GROUPS.find((one) => one.id === each.group);
      expect(group?.on, each.id).toBe(each.on);
    }
    for (const group of FEATURE_GROUPS) {
      expect(
        features.some((each) => each.group === group.id),
        group.id,
      ).toBe(true);
    }
    expect(new Set(FEATURE_GROUPS.map((group) => group.id)).size).toBe(
      FEATURE_GROUPS.length,
    );
  });

  test('lists a target’s features in its groups’ order', () => {
    const targets = new Set<FeatureTarget>(
      FEATURE_GROUPS.map((group) => group.on),
    );
    for (const target of targets) {
      const order = FEATURE_GROUPS.filter((group) => group.on === target).map(
        (group) => group.id,
      );
      const shown = featuresOn(target).map((each) => order.indexOf(each.group));
      expect(shown, target).toEqual([...shown].sort((a, b) => a - b));
      expect(shown.length, target).toBeGreaterThan(0);
    }
  });

  test('has what a picture, text and a shape can do', () => {
    expect(featuresOn('picture').map((each) => each.id)).toEqual([
      'perspective',
      'warp',
    ]);
    expect(featuresOn('text').map((each) => each.id)).toContain(
      'text-to-shapes',
    );
    expect(featuresOn('shape').map((each) => each.id)).toEqual([
      'to-path',
      'edit-points',
    ]);
  });
});
