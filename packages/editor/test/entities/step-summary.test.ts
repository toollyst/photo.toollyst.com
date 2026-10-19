import { layerTool } from '@photo/engine';
import { LayersIcon } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { stepSummary } from '../../src/entities/photo/lib/step-summary';

const say = (text: string, values?: Record<string, unknown>) =>
  text.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key]));

describe("a step's summary", () => {
  it('counts only the photos still open', () => {
    // A PDF's pages: this photo, then the photos it reads.
    const tool = layerTool('pdf', LayersIcon, {
      summarize: (values) => `${(values.photos as string[]).length + 1} pages`,
    });
    if (!tool) throw new Error('No pdf layer');
    const step = {
      id: 'pdf',
      toolId: tool.id,
      values: { photos: ['kept', 'closed'] },
      enabled: true,
    };
    expect(stepSummary(tool, step, () => true, say)).toBe('3 pages');
    expect(stepSummary(tool, step, (id) => id === 'kept', say)).toBe('2 pages');
  });
});
