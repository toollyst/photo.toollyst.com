import { describe, expect, it } from 'vitest';

import {
  cutToBytes,
  FILE_NAME_BYTES,
  fitFileName,
  fittedFileName,
  nameBytes,
} from '../../src';

/*
 * Names are kept whole in the document (RT-139), but a file system takes
 * 255 bytes a file name (APFS, ext4; NTFS 255 UTF-16 units) and a browser
 * adds its own (".crdownload", " (2)"), so a file's name is cut to fit
 * where it is made, by UTF-8 bytes, on a character, its ending kept (RT-163).
 */

const LONG_NAME = `${'Grand canyon sunset with the whole family '.repeat(12)}final`;
const KOREAN = '가족과 함께한 그랜드 캐니언의 해질녘 '.repeat(20);

describe('file names that every system takes (RT-163)', () => {
  it('leaves a name that fits as it is', () => {
    expect(fitFileName('IMG_0042', '.jpg')).toBe('IMG_0042.jpg');
    expect(cutToBytes('가족', 6)).toBe('가족');
  });

  it('cuts a long name by bytes and keeps its ending whole', () => {
    const name = fitFileName(LONG_NAME, '-03.png');
    expect(nameBytes(name)).toBeLessThanOrEqual(FILE_NAME_BYTES);
    expect(name.endsWith('-03.png')).toBe(true);
    expect(name.startsWith('Grand canyon sunset')).toBe(true);
  });

  it('cuts Korean on a character, three bytes each', () => {
    const name = fitFileName(KOREAN, '.jpg');
    expect(nameBytes(name)).toBeLessThanOrEqual(FILE_NAME_BYTES);
    expect(name.endsWith('.jpg')).toBe(true);
    expect(name).not.toContain('�');
    expect(KOREAN.startsWith(name.slice(0, -4))).toBe(true);
  });

  it('never splits a character made of several code points', () => {
    const family = '👨‍👩‍👧‍👦';
    const cut = cutToBytes(family.repeat(20), 30);
    expect(nameBytes(cut)).toBeLessThanOrEqual(30);
    expect(cut).toBe(family);
  });

  it('drops the spaces and dots a cut leaves at the end', () => {
    expect(cutToBytes('abc. def', 5)).toBe('abc');
  });

  it('fits a finished name by its middle, its start, number and extension kept', () => {
    expect(fittedFileName('card-02-Back.png')).toBe('card-02-Back.png');
    const first = fittedFileName(`${LONG_NAME}-01.png`);
    const second = fittedFileName(`${LONG_NAME}-02.png`);
    expect(nameBytes(first)).toBeLessThanOrEqual(FILE_NAME_BYTES);
    expect(first.startsWith('Grand canyon sunset')).toBe(true);
    expect(first.endsWith('final-01.png')).toBe(true);
    expect(first).not.toBe(second);
    const korean = fittedFileName(`${KOREAN}-3.jpg`);
    expect(nameBytes(korean)).toBeLessThanOrEqual(FILE_NAME_BYTES);
    expect(korean.endsWith('-3.jpg')).toBe(true);
    expect(korean).toContain('…');
  });
});
