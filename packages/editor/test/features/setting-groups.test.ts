import { defaultValues, type FormValues } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  revealedGroups,
  shownGroups,
} from '../../src/features/step-form/lib/shown';

const toolOf = (kind: string) => {
  const tool = getTool(`layer:${kind}`);
  if (!tool) throw new Error(kind);
  return tool;
};

/** What setting these over the defaults brings out, by group. */
const revealed = (kind: string, values: FormValues) => {
  const tool = toolOf(kind);
  const before = defaultValues(tool);
  return revealedGroups(tool, before, { ...before, ...values });
};

describe('the groups shown', () => {
  it('leave out those with nothing to show', () => {
    const labels = shownGroups(toolOf('gradient'), {}).map(({ id }) => id);
    expect(labels).toEqual(['top', 'Position and mix', 'Blend', 'Mask']);
  });
});

describe('what an option brings out', () => {
  it('is in the groups to open', () => {
    expect(revealed('path', { fillStyle: 'gradient' })).toEqual(['Fill']);
    expect(revealed('gradient', { gradientType: 'noise' })).toContain('Noise');
    expect(revealed('text', { hyphenate: true })).toContain(
      'Justification and hyphens',
    );
    expect(revealed('adjust', { mask: 'rect' })).toEqual(['Mask']);
  });

  it('is nothing when the same settings show', () => {
    expect(revealed('blur', { radius: 40 })).toEqual([]);
    expect(revealed('adjust', { exposure: 40 })).toEqual([]);
  });
});
