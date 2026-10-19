import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../testing';
import { connectAgent } from './connect';

const stepOf = (window: MemoryWindow, id: unknown, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps.find(
    (step) => step.id === id,
  );

const NONE = { at: null, style: null, text: null };

describe('text_style', () => {
  test('styles a word, paragraphs and edits the text by its words', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'SALE 50% off\nToday only', position: 'free' },
      layerId: null,
    });
    const { stepId } = added.data;
    const styled = await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'characters',
      at: { find: '50%' },
      style: { scale: 200, color: '#ff0000', font: 'Inter' },
    });
    expect(styled.data).toMatchObject({ changed: true });
    expect(stepOf(window, stepId)?.values.runs).toEqual([
      { start: 5, end: 8, scale: 200, color: '#ff0000', font: 'g:Inter' },
    ]);

    await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'paragraphs',
      at: { paragraphs: [1] },
      style: { align: 'right', spaceBefore: 40, color: '#00ff00' },
    });
    // A color is no paragraph setting: only align and space.
    expect(stepOf(window, stepId)?.values.runs).toEqual([
      { start: 5, end: 8, scale: 200, color: '#ff0000', font: 'g:Inter' },
      { start: 13, end: 23, align: 'right', spaceBefore: 40 },
    ]);

    await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'edit',
      at: { find: '50', occurrence: 0 },
      text: '70',
    });
    const step = stepOf(window, stepId);
    expect(step?.values.text).toBe('SALE 70% off\nToday only');
    expect(step?.values.runs).toEqual([
      { start: 5, end: 8, scale: 200, color: '#ff0000', font: 'g:Inter' },
      { start: 13, end: 23, align: 'right', spaceBefore: 40 },
    ]);

    // Settings back to the layer's.
    await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'characters',
      style: { clear: ['scale', 'color', 'font'] },
    });
    expect(stepOf(window, stepId)?.values.runs).toEqual([
      { start: 13, end: 23, align: 'right', spaceBefore: 40 },
    ]);
  });

  test('says when the words are not in the text', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Hello' },
      layerId: null,
    });
    const missing = call('text_style', {
      ...NONE,
      photoId: null,
      stepId: added.data.stepId,
      action: 'characters',
      at: { find: 'bye' },
      style: { underline: true },
    });
    await expect(missing).rejects.toThrow('"bye" is not in the text.');
  });
});
