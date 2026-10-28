import { describe, expect, it, vi } from 'vitest';

/*
 * A render for a file (Export) whose run the worker ends saying a photo it
 * reads changed while it was worked out runs once more, as the photos
 * show now, and gives its files; a second time, it fails as it says,
 * never waiting for good. Its result stays in the worker till it closes,
 * for what is read of it next.
 */

const engine = vi.hoisted(() => ({
  /** How each run asked ends: 'changed' or 'made'. */
  ends: [] as ('changed' | 'made')[],
  options: [] as unknown[],
  closed: 0,
}));

vi.mock('@photo/engine', async (original) => {
  const actual = await original<typeof import('@photo/engine')>();
  return {
    ...actual,
    renderEngine: {
      open: async () => {},
      close: () => {
        engine.closed++;
      },
      run: async (
        _: string,
        __: unknown,
        handlers: { onOutput: (report: unknown) => void },
        options: unknown,
      ) => {
        engine.options.push(options);
        if (engine.ends.shift() === 'changed') {
          throw new Error(actual.CHANGED_MEANWHILE);
        }
        handlers.onOutput({
          blob: new Blob(['made'], { type: 'image/png' }),
          width: 4,
          height: 3,
          thumb: null,
          tiles: [],
        });
        return 'done';
      },
    },
  };
});

const { renderDocumentFiles } = await import(
  '../../src/entities/photo/lib/render-steps'
);
const { CHANGED_MEANWHILE } = await import('@photo/engine');

const document = { steps: [], groups: {} };
const source = new Blob(['source'], { type: 'image/png' });

describe('a render for a file whose run says a photo it reads changed meanwhile', () => {
  it('runs once more and gives its files', async () => {
    engine.ends = ['changed', 'made'];
    engine.options = [];
    engine.closed = 0;
    const files = await renderDocumentFiles('again', source, document);
    expect(files.map(({ width, height }) => [width, height])).toEqual([[4, 3]]);
    expect(engine.options).toEqual([
      { preview: false, keep: true },
      { preview: false, keep: true },
    ]);
    expect(engine.closed).toBe(1);
  });

  it('fails as it says the second time', async () => {
    engine.ends = ['changed', 'changed'];
    engine.options = [];
    await expect(
      renderDocumentFiles('twice', source, document),
    ).rejects.toThrow(CHANGED_MEANWHILE);
    expect(engine.options).toHaveLength(2);
  });
});
