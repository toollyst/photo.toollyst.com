import { describe, expect, it } from 'vitest';

import {
  isTableFile,
  isWorkbook,
  tableText,
} from '../src/features/data-sheet/lib/table-file';

const utf16 = (text: string, big: boolean, mark: boolean) => {
  const units = [...(mark ? '\uFEFF' : ''), ...text].map((c) =>
    c.charCodeAt(0),
  );
  return Uint8Array.from(
    units.flatMap((unit) =>
      big ? [unit >> 8, unit & 255] : [unit & 255, unit >> 8],
    ),
  );
};

describe('a spreadsheet’s file as text', () => {
  it('reads what the spreadsheets of Korea, the west and Unicode write', () => {
    const text = 'name,도시\nKim,서울';
    expect(tableText(new TextEncoder().encode(text))).toBe(text);
    // CP949, as Excel's plain CSV on a Korean system: "도시,가". (The letters
    // it has over EUC-KR are the browser's to read; Node reads them or not.)
    expect(
      tableText(
        Uint8Array.from([0xb5, 0xb5, 0xbd, 0xc3, 0x2c, 0xb0, 0xa1]),
      ),
    ).toBe('도시,가');
    // Windows-1252: "été;à"
    expect(tableText(Uint8Array.from([0xe9, 0x74, 0xe9, 0x3b, 0xe0]))).toBe(
      'été;à',
    );
    // "Unicode text", with its mark and without.
    for (const big of [false, true]) {
      expect(tableText(utf16('name\tcity\nKim\tSeoul', big, true))).toContain(
        'name\tcity',
      );
      expect(tableText(utf16('name\tcity\nKim\tSeoul', big, false))).toBe(
        'name\tcity\nKim\tSeoul',
      );
    }
  });

  it('tells a sheet from a workbook', () => {
    expect(isTableFile(new File([], 'a.CSV'))).toBe(true);
    expect(isTableFile(new File([], 'a', { type: 'text/plain' }))).toBe(true);
    expect(isTableFile(new File([], 'a.xlsx'))).toBe(false);
    expect(isWorkbook(new File([], 'a.xlsx'))).toBe(true);
  });
});
