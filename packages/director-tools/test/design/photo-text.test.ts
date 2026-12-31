import type { WordLine } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const PHOTO = 'beach.jpg';

const line = (text: string, y: number, more: Partial<WordLine> = {}) => ({
  x: 300,
  y,
  width: 200,
  height: 40,
  angle: 0,
  text,
  sure: 0.95,
  ...more,
});

async function start(
  lines: WordLine[],
  mode: Parameters<typeof connectAgent>[1] = 'auto',
) {
  const window = createMemoryWindow();
  window.answers = async ({ ask }) =>
    ask.kind === 'strip'
      ? {
          kind: 'strip',
          strip: { data: new Uint8ClampedArray(4), width: 200, height: 64 },
        }
      : { kind: 'words', width: 1000, height: 500, lines };
  const font = {
    weight: 700,
    italic: false,
    like: 0.9,
    px: 40,
    letterSpacing: 0,
    middle: { x: 0, y: 0 },
    width: 5,
  };
  window.lineSet = {
    color: [255, 255, 255],
    lean: 0,
    ink: { left: 12, top: 12, right: 188, bottom: 52 },
    hole: [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    ],
    plain: true,
    fonts: ['g:Inter', 'g:Roboto', 'g:Lato'].map((each) => ({
      ...font,
      font: each,
    })),
  };
  return { window, agent: await connectAgent(window, mode) };
}

describe('the text in a photo', () => {
  test('is read: each line, where it is, and what is not sure', async () => {
    const { agent } = await start([
      line('Grand Opening', 50),
      line('무료 배송', 250, { angle: -12.34, sure: 0.61 }),
    ]);
    const { data } = await agent.call('read_text', { photoId: null });
    expect(data).toEqual({
      lines: [
        { line: 0, text: 'Grand Opening', at: [0.3, 0.1], size: [0.2, 0.08] },
        {
          line: 1,
          text: '무료 배송',
          at: [0.3, 0.5],
          size: [0.2, 0.08],
          angle: -12.3,
          sure: 0.61,
        },
      ],
    });
  });

  test('is made texts: the lines asked for, with the fonts nearly as like', async () => {
    const { window, agent } = await start([line('one', 50), line('two', 250)]);
    const { data } = await agent.call('text_to_layer', {
      photoId: null,
      lines: [1],
    });
    expect(data.texts).toMatchObject([
      { text: 'two', font: 'g:Inter', others: ['g:Roboto', 'g:Lato'] },
    ]);
    const steps = window.committed.get(PHOTO)?.steps ?? [];
    expect(steps.find(({ id }) => id === data.texts[0].stepId)?.values).toEqual(
      expect.objectContaining({ text: 'two', color: '#ffffff' }),
    );
  });

  test('is only proposed by an agent that may not change the photo', async () => {
    const { window, agent } = await start([line('one', 50)], 'propose');
    await agent.call('text_to_layer', { photoId: null });
    expect(window.committed.get(PHOTO)?.steps ?? []).toEqual([]);
  });

  test('says when there is none, or no such line', async () => {
    const { agent } = await start([]);
    const { data } = await agent.call('read_text', { photoId: null });
    expect(data).toEqual({ lines: [] });
    const none = await agent.attempt('text_to_layer', { photoId: null });
    expect(none.text).toContain('no text');
    const { agent: other } = await start([line('one', 50)]);
    const missing = await other.attempt('text_to_layer', {
      photoId: null,
      lines: [3],
    });
    expect(missing.text).toContain('no line 3');
  });
});
