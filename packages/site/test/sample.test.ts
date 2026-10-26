import { describe, expect, it } from 'vitest';

import {
  checksOf,
  isCheck,
  SAMPLES,
  type Sample,
  type SampleStep,
  toolsOf,
} from '../src/entities/sample';

const step = (tool: string): SampleStep => ({ name: 'A step', say: '', tool });
const sample = (...tools: string[]): Sample => ({
  id: 'a-sample',
  kind: 'design',
  title: 'A sample',
  request: '',
  width: 1080,
  height: 1080,
  widest: 1,
  steps: tools.map(step),
});

describe('a sample’s steps', () => {
  it('counts a step as a check when check is among its tools', () => {
    expect(isCheck(step('check'))).toBe(true);
    expect(isCheck(step('variables, check'))).toBe(true);
    expect(isCheck(step('check, set_values'))).toBe(true);
    expect(isCheck(step('add_layer · text'))).toBe(false);
    expect(checksOf(sample('open_file', 'check', 'check, select_area'))).toBe(
      2,
    );
  });

  it('lists the tools and the layers as recorded, once each', () => {
    expect(
      toolsOf(
        sample(
          'open_file',
          'add_layer · fill, pattern',
          'set_values, add_layer · adjust',
          'add_layer · shape …',
          'check',
          'check',
        ),
      ),
    ).toEqual([
      'open_file',
      'add_layer',
      'fill',
      'pattern',
      'set_values',
      'adjust',
      'shape',
      'check',
    ]);
  });

  it('never fills in what a record cut short', () => {
    for (const each of SAMPLES)
      for (const tool of toolsOf(each)) {
        expect(tool).not.toContain('…');
        expect(tool.trim()).toBe(tool);
        expect(tool).not.toBe('');
      }
  });
});
