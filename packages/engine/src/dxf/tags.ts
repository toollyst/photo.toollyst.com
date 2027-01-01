/*
 * A DXF file as its pairs of a code and a value, whether it is text or
 * AutoCAD's binary form. Pure.
 */

export type Tag = readonly [code: number, value: string | number];

const BINARY = 'AutoCAD Binary DXF\r\n\x1a\0';

/** The labels a `TextDecoder` knows the code pages a drawing names by. */
const PAGES: Readonly<Record<string, string>> = {
  ANSI_874: 'windows-874',
  ANSI_932: 'shift_jis',
  DOS932: 'shift_jis',
  ANSI_936: 'gbk',
  ANSI_949: 'euc-kr',
  ANSI_950: 'big5',
};

/** What kind of value a code has. */
function kindOf(code: number): 'text' | 'real' | 'whole' {
  if (
    (code >= 10 && code <= 59) ||
    (code >= 110 && code <= 149) ||
    (code >= 210 && code <= 239) ||
    (code >= 460 && code <= 469) ||
    (code >= 1010 && code <= 1059)
  ) {
    return 'real';
  }
  if (
    (code >= 60 && code <= 99) ||
    (code >= 160 && code <= 179) ||
    (code >= 270 && code <= 299) ||
    (code >= 370 && code <= 389) ||
    (code >= 400 && code <= 409) ||
    (code >= 420 && code <= 429) ||
    (code >= 440 && code <= 459) ||
    (code >= 1060 && code <= 1071)
  ) {
    return 'whole';
  }
  return 'text';
}

/** How the words of a file are written: as it says, or UTF-8 from 2007 on. */
function encodingOf(head: string): string {
  const version = /\$ACADVER\s+1\s+(AC\d+)/.exec(head)?.[1];
  if (version && version >= 'AC1021') return 'utf-8';
  const page = /\$DWGCODEPAGE\s+3\s+(\S+)/.exec(head)?.[1]?.toUpperCase();
  if (!page) return 'windows-1252';
  return PAGES[page] ?? page.replace(/^ANSI_/, 'windows-');
}

function decoderOf(label: string): TextDecoder {
  try {
    return new TextDecoder(label);
  } catch {
    return new TextDecoder('windows-1252');
  }
}

const readAs = (code: number, raw: string): string | number => {
  const kind = kindOf(code);
  if (kind === 'text') return raw;
  const number = Number.parseFloat(raw);
  return Number.isFinite(number) ? number : 0;
};

function textTags(bytes: Uint8Array): Tag[] {
  const head = new TextDecoder('windows-1252').decode(bytes.subarray(0, 65536));
  const text = decoderOf(encodingOf(head)).decode(bytes);
  const tags: Tag[] = [];
  let at = 0;
  const line = (): string | null => {
    if (at >= text.length) return null;
    let end = text.indexOf('\n', at);
    if (end < 0) end = text.length;
    const to = text.charCodeAt(end - 1) === 13 && end > at ? end - 1 : end;
    const out = text.slice(at, to);
    at = end + 1;
    return out;
  };
  for (;;) {
    const first = line();
    if (first === null) return tags;
    const second = line();
    if (second === null) return tags;
    const code = Number.parseInt(first, 10);
    if (!Number.isInteger(code)) {
      throw new Error('This is not a DXF drawing.');
    }
    tags.push([code, readAs(code, second)]);
  }
}

/** How a value of a code is kept in the binary form. */
function binaryKind(
  code: number,
): 'text' | 'real' | 'i16' | 'i32' | 'i64' | 'bool' | 'bytes' {
  if (code === 1004 || (code >= 310 && code <= 319)) return 'bytes';
  if (
    (code >= 90 && code <= 99) ||
    (code >= 420 && code <= 429) ||
    (code >= 440 && code <= 459) ||
    code === 1071
  ) {
    return 'i32';
  }
  if (code >= 160 && code <= 169) return 'i64';
  if (code >= 290 && code <= 299) return 'bool';
  const kind = kindOf(code);
  return kind === 'whole' ? 'i16' : kind;
}

function binaryTags(bytes: Uint8Array): Tag[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const head = new TextDecoder('windows-1252').decode(bytes.subarray(0, 65536));
  // As in the text form, past the codes between.
  const version = /\$ACADVER\0[\s\S]{1,2}(AC\d+)/.exec(head)?.[1];
  const page = /\$DWGCODEPAGE\0[\s\S]{1,2}([^\0]+)/.exec(head)?.[1];
  const words = decoderOf(
    version && version >= 'AC1021'
      ? 'utf-8'
      : page
        ? (PAGES[page.toUpperCase()] ??
          page.toUpperCase().replace(/^ANSI_/, 'windows-'))
        : 'windows-1252',
  );
  let at = BINARY.length;
  // Codes are two bytes since R13: the first is 0, so two zeros.
  const wide = bytes[at + 1] === 0;
  const tags: Tag[] = [];
  while (at < bytes.length) {
    let code: number;
    if (wide) {
      if (at + 2 > bytes.length) break;
      code = view.getUint16(at, true);
      at += 2;
    } else {
      code = bytes[at++];
      if (code === 255) {
        code = view.getUint16(at, true);
        at += 2;
      }
    }
    switch (binaryKind(code)) {
      case 'real':
        tags.push([code, view.getFloat64(at, true)]);
        at += 8;
        break;
      case 'i16':
        tags.push([code, view.getInt16(at, true)]);
        at += 2;
        break;
      case 'i32':
        tags.push([code, view.getInt32(at, true)]);
        at += 4;
        break;
      case 'i64':
        at += 8;
        break;
      case 'bool':
        tags.push([code, bytes[at++]]);
        break;
      case 'bytes':
        at += bytes[at] + 1;
        break;
      default: {
        const end = bytes.indexOf(0, at);
        const to = end < 0 ? bytes.length : end;
        tags.push([code, words.decode(bytes.subarray(at, to))]);
        at = to + 1;
      }
    }
  }
  return tags;
}

/** The pairs of a DXF file, in order. Throws when it is none. */
export function dxfTags(bytes: Uint8Array): Tag[] {
  const start = String.fromCharCode(...bytes.subarray(0, BINARY.length));
  const tags = start === BINARY ? binaryTags(bytes) : textTags(bytes);
  if (!tags.some(([code, value]) => code === 2 && value === 'ENTITIES')) {
    throw new Error('This is not a DXF drawing.');
  }
  return tags;
}
