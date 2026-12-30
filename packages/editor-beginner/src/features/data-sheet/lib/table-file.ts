/*
 * A spreadsheet's file as text. What it is written in isn't said in it:
 * Excel saves the plain CSV of a Korean system in CP949, "Unicode text" in
 * UTF-16, and the rest in UTF-8, with or without a mark.
 */

const isTableName = (name: string) => /\.(csv|tsv|tab|txt)$/i.test(name);

export const isTableFile = (file: File) =>
  isTableName(file.name) ||
  ['text/csv', 'text/tab-separated-values', 'text/plain'].includes(file.type);

/** A workbook itself: its cells are copied over, or saved as CSV. */
export const isWorkbook = (file: File) =>
  /\.(xlsx?|xlsm|ods|numbers)$/i.test(file.name);

/** The bytes as text in an encoding; null when they aren't in it. */
function read(bytes: Uint8Array, encoding: string): string | null {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/** Every other byte of the start is none: letters of two bytes each. */
function twoBytes(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  const start = bytes.subarray(0, 512);
  const none = [0, 0];
  for (const [i, byte] of start.entries()) if (byte === 0) none[i % 2]++;
  const half = start.length / 2;
  if (none[1] > half * 0.3 && none[0] < half * 0.05) return 'utf-16le';
  if (none[0] > half * 0.3 && none[1] < half * 0.05) return 'utf-16be';
  return null;
}

/** What a sheet's bytes say. Korean before the west: letters with accents alone are seldom Korean ones. */
export function tableText(bytes: Uint8Array): string {
  const wide = twoBytes(bytes);
  if (wide) return new TextDecoder(wide).decode(bytes);
  return (
    read(bytes, 'utf-8') ??
    read(bytes, 'euc-kr') ??
    new TextDecoder('windows-1252').decode(bytes)
  );
}
