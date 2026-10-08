import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import { stepSummary } from '../../src/entities/photo/lib/step-summary';

const say = (text: string, values?: Record<string, unknown>) =>
  text.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key]));

describe("a step's summary", () => {
  it('counts only the photos still open', () => {
    const tool = getTool('image-to-pdf');
    if (!tool) throw new Error('No image-to-pdf');
    const step = {
      id: 'pdf',
      toolId: tool.id,
      values: { photos: ['kept', 'closed'], size: 'a4' },
      enabled: true,
    };
    expect(stepSummary(tool, step, () => true, say)).toBe('3 pages · A4');
    expect(stepSummary(tool, step, (id) => id === 'kept', say)).toBe(
      '2 pages · A4',
    );
  });
});
