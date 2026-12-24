import { expect, test } from 'vitest';

import { holdsPhotos, isOneColor, type Step } from '../src';
import { levelsAt } from './fixtures';

test('a picture of one color, or clear, is no photo', () => {
  expect(isOneColor(levelsAt({ 255: 900 }))).toBe(true);
  expect(isOneColor(levelsAt({}))).toBe(true);
  expect(isOneColor(levelsAt({ 255: 900, 254: 1 }))).toBe(false);
});

test('a collage or a panorama that shows puts photos on the bottom', () => {
  const step = (toolId: string, enabled = true): Step => ({
    id: toolId,
    toolId,
    values: {},
    enabled,
  });
  const holds = (...steps: Step[]) => holdsPhotos({ steps, groups: {} });
  expect(holds(step('layer:collage'))).toBe(true);
  expect(holds(step('layer:panorama'), step('layer:adjust'))).toBe(true);
  expect(holds(step('layer:collage', false))).toBe(false);
  expect(holds(step('layer:adjust'), step('layer:image'))).toBe(false);
});
