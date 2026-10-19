import { describe, expect, it } from 'vitest';

import {
  calculations,
  deleteChannel,
  loadChannel,
  readDocument,
  renameChannel,
  saveChannel,
  savedDocument,
  selectArea,
} from '../src';
import { after as apply, EMPTY } from './fixtures';

const RECT = { x: 0.1, y: 0.1, width: 0.3, height: 0.3 };
const OVAL = { x: 0.5, y: 0.5, width: 0.4, height: 0.4 };

describe('saved selections', () => {
  const selected = apply(
    EMPTY,
    selectArea(EMPTY, { kind: 'rect', rect: RECT }),
  );

  it('saves the selection by name, and loads it back after it is gone', () => {
    const saved = saveChannel(selected, { name: 'Sky' });
    expect(saved?.result).toBe('channel-1');
    const kept = apply(selected, saved);
    expect(kept.channels).toEqual([
      { id: 'channel-1', name: 'Sky', area: selected.area },
    ]);
    const next = apply(kept, saveChannel(kept));
    expect(next.channels?.[1].name).toBe('Alpha 1');

    const cleared = { ...next, area: undefined };
    const loaded = apply(cleared, loadChannel(cleared, 'channel-1'));
    expect(loaded.area).toEqual(selected.area);
    expect(saveChannel(cleared)).toBeNull();
    expect(loadChannel(cleared, 'channel-1', 'subtract')).toBeNull();
  });

  it('loads a channel into the selection and saves into a channel', () => {
    const kept = apply(selected, saveChannel(selected, { name: 'Box' }));
    const oval = apply(kept, selectArea(kept, { kind: 'ellipse', rect: OVAL }));
    const both = apply(oval, loadChannel(oval, 'channel-1', 'add'));
    expect(both.area?.parts.map((part) => part.shape.kind)).toEqual([
      'ellipse',
      'area',
    ]);
    const into = apply(
      oval,
      saveChannel(oval, { into: 'channel-1', change: 'add' }),
    );
    expect(into.channels?.[0].area.parts).toHaveLength(2);
    expect(into.channels?.[0].name).toBe('Box');
  });

  it('renames and deletes, each one undo, with nothing to do as null', () => {
    const kept = apply(selected, saveChannel(selected));
    const renamed = apply(kept, renameChannel(kept, 'channel-1', 'Hair'));
    expect(renamed.channels?.[0].name).toBe('Hair');
    expect(renameChannel(renamed, 'channel-1', 'Hair')).toBeNull();
    const gone = apply(renamed, deleteChannel(renamed, 'channel-1'));
    expect(gone.channels).toBeUndefined();
    expect(deleteChannel(gone, 'channel-1')).toBeNull();
  });

  it('are kept with the document and read back; a broken one is left out', () => {
    const kept = apply(selected, saveChannel(selected, { name: 'Sky' }));
    const file = savedDocument(kept);
    expect(file.channels).toHaveLength(1);
    const read = readDocument(
      JSON.parse(
        JSON.stringify({
          ...file,
          channels: [...(file.channels ?? []), { id: 'x', area: 'nope' }],
        }),
      ),
    );
    expect(read.channels).toEqual(kept.channels);
    // A version 3 document, from before channels, reads as it was.
    expect(readDocument({ ...savedDocument(EMPTY), version: 3 })).toEqual(
      EMPTY,
    );
  });
});

describe('Calculations', () => {
  const selected = apply(
    EMPTY,
    selectArea(EMPTY, { kind: 'rect', rect: RECT }),
  );
  const saved = apply(selected, saveChannel(selected, { name: 'Oval' }));

  it('blends two sources into a new channel, the selection left as it was', () => {
    const made = calculations(saved, {
      source: { channel: 'red' },
      onto: { saved: 'channel-1', invert: true },
      blend: 'multiply',
      opacity: 80,
      name: 'Mixed',
    });
    expect(made?.label).toBe('Calculations');
    expect(made?.result).toBe('channel-2');
    const after = apply(saved, made);
    expect(after.area).toEqual(saved.area);
    const [part] = after.channels?.[1].area.parts ?? [];
    expect(after.channels?.[1].name).toBe('Mixed');
    expect(part.shape).toMatchObject({
      kind: 'calc',
      blend: 'multiply',
      opacity: 80,
      source: { parts: [{ shape: { kind: 'channel', channel: 'red' } }] },
      onto: { invert: true },
    });
  });

  it('makes the selection, and needs its sources', () => {
    const made = calculations(saved, {
      source: { selection: true },
      onto: { channel: 'luminosity', from: 'nope' },
      blend: 'screen',
      into: 'selection',
    });
    expect(apply(saved, made).area?.parts[0].shape.kind).toBe('calc');
    expect(
      calculations(EMPTY, {
        source: { selection: true },
        onto: { channel: 'red' },
        blend: 'add',
      }),
    ).toBeNull();
    expect(
      calculations(saved, {
        source: { saved: 'channel-9' },
        onto: { channel: 'red' },
        blend: 'add',
      }),
    ).toBeNull();
  });

  it('is kept with the document and read back', () => {
    const after = apply(
      saved,
      calculations(saved, {
        source: { channel: 'green' },
        onto: { channel: 'blue' },
        blend: 'difference',
      }),
    );
    const back = readDocument(JSON.parse(JSON.stringify(savedDocument(after))));
    expect(back.channels).toEqual(after.channels);
  });
});
