import { resolveColor } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import {
  colorSettings,
  documentAssets,
  readDocument,
  savedDocument,
  setColorSettings,
} from '../../src';
import { after, EMPTY } from '../fixtures';

describe('color settings', () => {
  test('set, merged, put back to defaults, one undo each', () => {
    const set = setColorSettings(EMPTY, {
      cmyk: { blackGeneration: 'heavy', totalLimit: 320 },
      intent: 'perceptual',
      proof: { paper: true },
    });
    const photo = after(EMPTY, set);
    expect(colorSettings(photo)).toEqual({
      cmyk: { blackGeneration: 'heavy', totalLimit: 320 },
      intent: 'perceptual',
      proof: { paper: true },
    });
    const merged = after(
      photo,
      setColorSettings(photo, { cmyk: { totalLimit: null, dotGain: 15 } }),
    );
    expect(colorSettings(merged).cmyk).toEqual({
      blackGeneration: 'heavy',
      dotGain: 15,
    });
    const cleared = after(
      merged,
      setColorSettings(merged, { cmyk: null, intent: null, proof: null }),
    );
    expect(cleared.layout?.color).toBeUndefined();
    expect(setColorSettings(cleared, { proof: null })).toBeNull();
  });

  test('kept in the document file, out of range values held to range', () => {
    const photo = after(
      EMPTY,
      setColorSettings(EMPTY, { cmyk: { dotGain: 25 }, blackPoint: false }),
    );
    const read = readDocument(savedDocument(photo));
    expect(colorSettings(read)).toEqual({
      cmyk: { dotGain: 25 },
      blackPoint: false,
    });
    const odd = readDocument({
      ...savedDocument(photo),
      layout: { color: { cmyk: { totalLimit: 999 }, intent: 'nope' } },
    } as never);
    expect(colorSettings(odd)).toEqual({ cmyk: { totalLimit: 400 } });
  });

  test('a printer’s tables are among what the document needs kept', () => {
    const press = {
      name: 'News',
      model: 'cmyk' as const,
      asset: 'press-0123456789abcdef',
    };
    const photo = after(EMPTY, setColorSettings(EMPTY, { press }));
    expect(documentAssets(photo)).toContain(press.asset);
    expect(colorSettings(readDocument(savedDocument(photo))).press).toEqual(
      press,
    );
    const gone = after(photo, setColorSettings(photo, { press: null }));
    expect(documentAssets(gone)).not.toContain(press.asset);
  });

  test('another paper is printed as that one is', () => {
    const photo = after(
      EMPTY,
      setColorSettings(EMPTY, { cmyk: { inks: 'news' } }),
    );
    const read = readDocument(savedDocument(photo));
    expect(resolveColor(colorSettings(read)).cmyk).toMatchObject({
      inks: 'news',
      dotGain: 26,
      totalLimit: 240,
    });
  });

  test('a printer’s profile is the press, kept and taken away', () => {
    const press = { name: 'Glossy paper', icc: 'AAAA' };
    const photo = after(EMPTY, setColorSettings(EMPTY, { press }));
    expect(colorSettings(photo).press).toEqual(press);
    const read = readDocument(savedDocument(photo));
    expect(colorSettings(read).press).toEqual(press);
    const gone = after(photo, setColorSettings(photo, { press: null }));
    expect(gone.layout?.color).toBeUndefined();
  });
});
