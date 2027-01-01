import { describe, expect, it } from 'vitest';

import { lockPdf, type PdfLock } from '../../src/codecs/pdf-lock';
import { PdfFile, pdfCatalog, pdfText } from '../../src/render/export/pdf-file';

const CONTENT = 'q 1 0 0 rg 10 10 50 50 re f Q';
const NOTE = '비밀 (a) note';

/** A page with a red square, and words on it. */
function square(): Blob {
  const file = new PdfFile();
  const content = file.add('', PdfFile.content(CONTENT));
  const pages = file.reserve();
  const page = file.add(
    `/Type /Page /Parent ${pages} 0 R /MediaBox [0 0 100 100] /Contents ${content} 0 R /Note ${pdfText(NOTE)}`,
  );
  return file.blob(pdfCatalog(file, pages, [page]));
}

type Bytes = Uint8Array<ArrayBuffer>;
/** A file with each byte a letter. */
const textOf = async (pdf: Blob) =>
  Array.from(new Uint8Array(await pdf.arrayBuffer()), (byte) =>
    String.fromCharCode(byte),
  ).join('');
const bytesOf = (text: string): Bytes =>
  Uint8Array.from(text, (c) => c.charCodeAt(0) & 255);
const fromHex = (hex: string): Bytes =>
  Uint8Array.from(hex.match(/../g) ?? [], (two) => Number.parseInt(two, 16));
const joined = (...parts: Uint8Array[]): Bytes =>
  Uint8Array.from(parts.flatMap((part) => [...part]));

/* A reader, as the standard says one opens a file (ISO 32000-2, 7.6.4). */

const key = (bytes: Bytes) =>
  crypto.subtle.importKey('raw', bytes, 'AES-CBC', false, [
    'encrypt',
    'decrypt',
  ]);
const aes = async (
  way: 'encrypt' | 'decrypt',
  k: Bytes,
  iv: Bytes,
  of: Bytes,
) =>
  new Uint8Array(
    await crypto.subtle[way]({ name: 'AES-CBC', iv }, await key(k), of),
  );
/** Whole blocks with no padding opened: WebCrypto takes one more that says so. */
async function opened(k: Bytes, iv: Bytes, sealed: Bytes) {
  const pad = await aes('encrypt', k, sealed.slice(-16), new Uint8Array(0));
  return aes('decrypt', k, iv, joined(sealed, pad));
}

async function hash(password: Bytes, salt: Bytes, user: Bytes) {
  const sha = async (bits: number, of: Bytes) =>
    new Uint8Array(await crypto.subtle.digest(`SHA-${bits}`, of));
  let k = await sha(256, joined(password, salt, user));
  for (let i = 0; ; i++) {
    const one = joined(password, k, user);
    const all = joined(...Array.from({ length: 64 }, () => one));
    const e = (
      await aes('encrypt', k.slice(0, 16), k.slice(16, 32), all)
    ).slice(0, all.length);
    const number = [...e.slice(0, 16)].reduce(
      (sum, byte) => (sum * 256 + byte) % 3,
      0,
    );
    k = await sha([256, 384, 512][number], e);
    if (i >= 63 && e[e.length - 1] <= i - 31) return k.slice(0, 32);
  }
}

/** What a password gets out of a file: what it draws, what its note says, and what is allowed; null when it isn't one of its. */
async function unlocked(file: string, password: string) {
  const said = (name: string) =>
    fromHex(new RegExp(`/${name} <([0-9a-f]+)>`).exec(file)?.[1] ?? '');
  const typed = new TextEncoder().encode(password) as Bytes;
  const zero = new Uint8Array(16);
  const user = said('U');
  for (const [check, sealed, more] of [
    [user, said('UE'), new Uint8Array(0)],
    [said('O'), said('OE'), user],
  ]) {
    const right = await hash(typed, check.slice(32, 40), more);
    if (right.join() !== check.slice(0, 32).join()) continue;
    const fileKey = await opened(
      await hash(typed, check.slice(40, 48), more),
      zero,
      sealed,
    );
    const open = (of: Bytes) =>
      aes('decrypt', fileKey, of.slice(0, 16), of.slice(16));
    const perms = await opened(fileKey, zero, said('Perms'));
    const allowed = new DataView(perms.buffer).getInt32(0, true);
    expect(allowed).toBe(Number(/\/P (-?\d+)/.exec(file)?.[1]));
    expect(String.fromCharCode(...perms.slice(8, 12))).toBe('Tadb');
    const at = file.indexOf('\nstream\n') + 8;
    const length = Number(/\/Length (\d+)/.exec(file)?.[1]);
    return {
      draws: new TextDecoder().decode(
        await open(bytesOf(file.slice(at, at + length))),
      ),
      note: await open(said('Note')),
      allowed: [3, 4, 5, 6, 9, 10, 11, 12].filter(
        (bit) => allowed & (1 << (bit - 1)),
      ),
    };
  }
  return null;
}

const locked = async (lock: PdfLock, pdf = square()) =>
  textOf(await lockPdf(pdf, lock));

describe('a PDF with a password', () => {
  it('says nothing of what is in it', async () => {
    expect(await textOf(square())).toContain(CONTENT);
    const file = await locked({ open: 'open sesame' });
    expect(file.startsWith('%PDF-2.0')).toBe(true);
    expect(file).not.toContain(CONTENT);
    expect(file).not.toContain('note');
    expect(file).toContain('/MediaBox [0 0 100 100]');
  });

  it('points at each object where it is', async () => {
    const file = await locked({ open: 'a' });
    const at = Number(/startxref\n(\d+)/.exec(file)?.[1]);
    const rows = [...file.slice(at).matchAll(/^(\d{10}) 00000 n/gm)];
    expect(rows).toHaveLength(5);
    rows.forEach(([, place], i) => {
      expect(file.slice(Number(place)).startsWith(`${i + 1} 0 obj`)).toBe(true);
    });
  });

  it('opens with its password or its owner’s, and says what is allowed', async () => {
    const file = await locked({
      open: '열려라 참깨',
      owner: 'boss',
      print: true,
    });
    expect(await unlocked(file, 'wrong')).toBeNull();
    for (const password of ['열려라 참깨', 'boss']) {
      const read = await unlocked(file, password);
      expect(read?.draws).toBe(CONTENT);
      // Its words, as UTF-16.
      expect(new TextDecoder('utf-16be').decode(read?.note.slice(2))).toBe(
        NOTE,
      );
      // Printing, and reading aloud, which is always.
      expect(read?.allowed).toEqual([3, 10, 12]);
    }
  });

  it('opens to anyone with only an owner’s', async () => {
    const file = await locked({ owner: 'boss', copy: true, change: true });
    const read = await unlocked(file, '');
    expect(read?.draws).toBe(CONTENT);
    expect(read?.allowed).toEqual([4, 5, 6, 9, 10, 11]);
  });

  it('keeps nothing of it as it was before a change at its end', async () => {
    const pdf = await textOf(square());
    const table = Number(/startxref\n(\d+)/.exec(pdf)?.[1]);
    const trailer = /trailer\n<< (.*) >>/.exec(pdf)?.[1];
    // Its content written over, as what is said of a photo is.
    const again = '1 0 obj\n<< /Length 3 >>\nstream\nq Q\nendstream\nendobj\n';
    const changed = `${pdf}${again}xref\n1 1\n${String(pdf.length).padStart(10, '0')} 00000 n \ntrailer\n<< ${trailer} /Prev ${table} >>\nstartxref\n${pdf.length + again.length}\n%%EOF\n`;
    const file = await locked({ open: 'a' }, new Blob([bytesOf(changed)]));
    expect((await unlocked(file, 'a'))?.draws).toBe('q Q');
    expect(file.match(/\b1 0 obj/g)).toHaveLength(1);
    expect(file).not.toContain('/Prev');
  });

  it('is one this app wrote, not locked already', async () => {
    await expect(lockPdf(new Blob(['%PDF-1.4 x']), {})).rejects.toThrow();
    const once = await lockPdf(square(), { open: 'a' });
    await expect(lockPdf(once, { open: 'b' })).rejects.toThrow();
  });
});
