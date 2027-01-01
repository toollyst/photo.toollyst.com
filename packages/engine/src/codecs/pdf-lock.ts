/*
 * A PDF locked with a password, as PDF 2.0 does (ISO 32000-2, the standard
 * handler's revision 6: AES with 256-bit keys): every string and stream of
 * the file is encrypted with a key only a password gives. One password
 * opens it; another, or the same, lets everything be done with it, and
 * without that one a reader keeps people from what isn't allowed (an
 * agreement readers keep, as the standard says; the contents are open to
 * whoever can open it). For files this app writes: objects one after the
 * other with a plain table at the end. Plain bytes, the keys by WebCrypto.
 */

export type PdfLock = {
  /** What it takes to open it; anyone can when left out. */
  open?: string;
  /** What it takes to do more than is allowed here; as `open` when left out. */
  owner?: string;
  /** What those who open it may do. */
  print?: boolean;
  copy?: boolean;
  change?: boolean;
};

type Bytes = Uint8Array<ArrayBuffer>;

const encoder = new TextEncoder();
const ascii = (bytes: Uint8Array) => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return text;
};
const hexOf = (bytes: Uint8Array) =>
  `<${[...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')}>`;

const joined = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((sum, each) => sum + each.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const random = (length: number) =>
  crypto.getRandomValues(new Uint8Array(length));

const keyOf = (bytes: Uint8Array) =>
  crypto.subtle.importKey('raw', bytes as Bytes, 'AES-CBC', false, ['encrypt']);

/** AES-CBC with the padding PDF streams have, `iv` first. */
async function encrypted(key: CryptoKey, data: Uint8Array): Promise<Bytes> {
  const iv = random(16);
  const made = await crypto.subtle.encrypt(
    { name: 'AES-CBC', iv },
    key,
    data as Bytes,
  );
  return joined(iv, new Uint8Array(made));
}

/** AES-CBC of whole blocks, no padding: WebCrypto's own block of it is left out. */
async function blocks(
  key: Uint8Array,
  iv: Uint8Array,
  data: Uint8Array,
): Promise<Bytes> {
  const made = await crypto.subtle.encrypt(
    { name: 'AES-CBC', iv: iv as Bytes },
    await keyOf(key),
    data as Bytes,
  );
  return new Uint8Array(made, 0, data.length);
}

const sha = async (bits: 256 | 384 | 512, data: Uint8Array) =>
  new Uint8Array(await crypto.subtle.digest(`SHA-${bits}`, data as Bytes));

/** The standard's hash of a password with a salt (Algorithm 2.B); `user`: the user password's 48 bytes, for the owner's. */
async function hashed(
  password: Uint8Array,
  salt: Uint8Array,
  user: Uint8Array = new Uint8Array(),
): Promise<Uint8Array> {
  let key = await sha(256, joined(password, salt, user));
  for (let round = 0, last = 0; round < 64 || last > round - 32; round++) {
    const once = joined(password, key, user);
    const many = new Uint8Array(once.length * 64);
    for (let i = 0; i < 64; i++) many.set(once, i * once.length);
    const made = await blocks(key.slice(0, 16), key.slice(16, 32), many);
    // The first 16 bytes as a number, over three: 256 is 1 over it.
    const rest = made.subarray(0, 16).reduce((sum, byte) => sum + byte, 0) % 3;
    key = await sha(([256, 384, 512] as const)[rest], made);
    last = made[made.length - 1];
  }
  return key.slice(0, 32);
}

/** A password as the standard takes it: its letters composed, 127 bytes at most. */
const passwordBytes = (password: string) =>
  encoder.encode(password.normalize('NFKC')).slice(0, 127);

/** What a password unlocks with: 32 bytes it is checked by with two salts, and the file's key under it. */
async function entryOf(
  password: Uint8Array,
  fileKey: Uint8Array,
  user?: Uint8Array,
): Promise<{ check: Bytes; key: Bytes }> {
  const [validation, forKey] = [random(8), random(8)];
  return {
    check: joined(await hashed(password, validation, user), validation, forKey),
    key: await blocks(
      await hashed(password, forKey, user),
      new Uint8Array(16),
      fileKey,
    ),
  };
}

/** What is allowed, as the standard's bits (reading aloud always is). */
function permissionsOf({ print, copy, change }: PdfLock): number {
  const bit = (n: number, on = true) => (on ? 1 << (n - 1) : 0);
  let bits = -1 & ~0b11;
  for (const [n, on] of [
    [3, print],
    [12, print],
    [5, copy],
    [4, change],
    [6, change],
    [9, change],
    [11, change],
  ] as const) {
    if (!on) bits &= ~bit(n);
  }
  return bits;
}

/** The encryption dictionary, and the key it gives. */
async function lockOf(lock: PdfLock) {
  const fileKey = random(32);
  const open = passwordBytes(lock.open ?? '');
  const owner = passwordBytes(lock.owner || (lock.open ?? ''));
  const user = await entryOf(open, fileKey);
  const own = await entryOf(owner, fileKey, user.check);
  const allowed = permissionsOf(lock);
  const perms = new Uint8Array(16);
  const view = new DataView(perms.buffer);
  view.setInt32(0, allowed, true);
  view.setInt32(4, -1, true);
  perms.set(encoder.encode('Tadb'), 8);
  perms.set(random(4), 12);
  const sealed = await blocks(fileKey, new Uint8Array(16), perms);
  return {
    key: await keyOf(fileKey),
    entries: `/Filter /Standard /V 5 /R 6 /Length 256 /P ${allowed} /U ${hexOf(user.check)} /UE ${hexOf(user.key)} /O ${hexOf(own.check)} /OE ${hexOf(own.key)} /Perms ${hexOf(sealed)} /CF << /StdCF << /Type /CryptFilter /CFM /AESV3 /AuthEvent /DocOpen /Length 32 >> >> /StmF /StdCF /StrF /StdCF /EncryptMetadata true`,
  };
}

/** Where a string that starts at `at` of a dictionary's text ends, and its bytes. */
function stringAt(text: string, at: number): { end: number; bytes: Bytes } {
  const bytes: number[] = [];
  if (text[at] === '<') {
    const end = text.indexOf('>', at);
    const digits = text.slice(at + 1, end).replace(/\s/g, '');
    for (let i = 0; i < digits.length; i += 2) {
      bytes.push(Number.parseInt(digits.slice(i, i + 2).padEnd(2, '0'), 16));
    }
    return { end: end + 1, bytes: Uint8Array.from(bytes) };
  }
  const SAID: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12 };
  let depth = 1;
  let i = at + 1;
  for (; depth > 0 && i < text.length; i++) {
    const c = text[i];
    if (c === '\\') {
      i++;
      const octal = /^[0-7]{1,3}/.exec(text.slice(i, i + 3))?.[0];
      if (octal) {
        bytes.push(Number.parseInt(octal, 8) & 255);
        i += octal.length - 1;
      } else if (text[i] !== '\n') {
        bytes.push(SAID[text[i]] ?? text.charCodeAt(i));
      }
      continue;
    }
    if (c === '(') depth++;
    if (c === ')' && --depth === 0) continue;
    bytes.push(text.charCodeAt(i));
  }
  return { end: i, bytes: Uint8Array.from(bytes) };
}

/** An object's text with each string in it encrypted. */
async function lockedText(text: string, key: CryptoKey): Promise<string> {
  const out: string[] = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '<' && text[i + 1] === '<') {
      i++;
      continue;
    }
    if (c !== '(' && c !== '<') continue;
    const { end, bytes } = stringAt(text, i);
    out.push(text.slice(from, i), hexOf(await encrypted(key, bytes)));
    from = end;
    i = end - 1;
  }
  return [...out, text.slice(from)].join('');
}

const NOT_OURS = 'This PDF can’t be locked.';

/** Where each object of a file is as it was last written, what its newest trailer says, and where its first object starts. */
async function layoutOf(pdf: Blob) {
  const read = async (from: number, to: number) =>
    ascii(new Uint8Array(await pdf.slice(from, to).arrayBuffer()));
  const places = new Map<number, number>();
  let trailer = '';
  const tail = await read(Math.max(0, pdf.size - 64), pdf.size);
  let at = Number(/startxref\s+(\d+)/.exec(tail)?.[1] ?? Number.NaN);
  let end = pdf.size;
  while (Number.isFinite(at)) {
    // A table and its trailer; one before it is where this one says.
    const text = await read(at, end);
    const said = /trailer\s*<<([\s\S]*?)>>\s*startxref/.exec(text)?.[1];
    if (said === undefined) throw new Error(NOT_OURS);
    trailer ||= said;
    for (const [, first, , rows] of text.matchAll(
      /^(\d+) (\d+) ?\n((?:\d{10} \d{5} [fn] ?\r?\n?)+)/gm,
    )) {
      const lines = [...rows.matchAll(/(\d{10}) \d{5} ([fn])/g)];
      for (const [i, [, place, kind]] of lines.entries()) {
        const id = Number(first) + i;
        if (kind === 'n' && !places.has(id)) places.set(id, Number(place));
      }
    }
    end = at;
    at = Number(/\/Prev (\d+)/.exec(said)?.[1] ?? Number.NaN);
  }
  if (!places.size || /\/Encrypt\b/.test(trailer)) throw new Error(NOT_OURS);
  return { places, trailer };
}

/** A PDF this app wrote, locked; nothing of it as it was before a later change is left in it. */
export async function lockPdf(pdf: Blob, lock: PdfLock): Promise<Blob> {
  const read = async (from: number, to: number) =>
    new Uint8Array(await pdf.slice(from, to).arrayBuffer());
  const { places, trailer } = await layoutOf(pdf);
  const { key, entries } = await lockOf(lock);
  const parts: BlobPart[] = [];
  let at = 0;
  const put = (part: string | Bytes) => {
    const piece = typeof part === 'string' ? latin(part) : part;
    parts.push(piece);
    at += piece.length;
  };
  // Revision 6 is PDF 2.0's. None of the file goes in as it was.
  put('%PDF-2.0\n%\xe2\xe3\xcf\xd3\n');
  const now = new Map<number, number>();
  for (const [id, start] of [...places].sort(([a], [b]) => a - b)) {
    now.set(id, at);
    // What it says, before its stream if it has one: read on until it ends.
    let text = '';
    let found: RegExpExecArray | null = null;
    for (let to = start; !found; ) {
      if (to >= pdf.size) throw new Error(NOT_OURS);
      const from = to;
      to += 65_536;
      text += ascii(await read(from, to));
      found = /\n(?:stream\n|endobj)/.exec(text);
    }
    const says = text.slice(0, found.index);
    if (found[0] === '\nendobj') {
      put(`${await lockedText(says, key)}\nendobj\n`);
      continue;
    }
    const length = Number(/\/Length (\d+)/.exec(says)?.[1]);
    if (!Number.isFinite(length)) throw new Error(NOT_OURS);
    const data = start + found.index + found[0].length;
    const sealed = await encrypted(key, await read(data, data + length));
    const locked = await lockedText(says, key);
    put(locked.replace(/\/Length \d+/, `/Length ${sealed.length}`));
    put('\nstream\n');
    put(sealed);
    put('\nendstream\nendobj\n');
  }
  const last = Math.max(...places.keys()) + 1;
  now.set(last, at);
  put(`${last} 0 obj\n<< ${entries} >>\nendobj\n`);
  const table = at;
  const rows = Array.from({ length: last + 1 }, (_, id) => {
    const place = now.get(id);
    return place === undefined
      ? '0000000000 65535 f \n'
      : `${String(place).padStart(10, '0')} 00000 n \n`;
  });
  const kept = trailer.replace(/\/(Size|Prev) \d+/g, '').trim();
  const id = /\/ID\b/.test(kept)
    ? ''
    : ` /ID [${hexOf(random(16))} ${hexOf(random(16))}]`;
  put(
    `xref\n0 ${last + 1}\n${rows.join('')}trailer\n<< /Size ${last + 1} ${kept} /Encrypt ${last} 0 R${id} >>\nstartxref\n${table}\n%%EOF\n`,
  );
  return new Blob(parts, { type: 'application/pdf' });
}

/** Text whose letters are bytes, as those. */
const latin = (text: string): Bytes =>
  Uint8Array.from(text, (c) => c.charCodeAt(0));
