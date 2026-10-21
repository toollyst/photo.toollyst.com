/*
 * A variable TrueType font made in code, for tests (no font files are
 * kept): one axis, Weight ("wght", 100–400–900), named instances Light
 * (300) and Bold (700), and one letter, "I": a bar from x 50 to 150 and
 * 0 to 700 units tall on a 1000-unit em, its advance 600. Its gvar moves
 * the bar's right edge 400 units right at 900, so at 650 it ends at 350.
 * A space is 250 wide.
 */

type Table = { tag: string; bytes: Uint8Array };

class Writer {
  private out: number[] = [];
  u8(n: number) {
    this.out.push(n & 0xff);
    return this;
  }
  u16(n: number) {
    return this.u8(n >> 8).u8(n);
  }
  i16(n: number) {
    return this.u16(n < 0 ? n + 0x10000 : n);
  }
  u32(n: number) {
    return this.u16(Math.floor(n / 0x10000) & 0xffff).u16(n & 0xffff);
  }
  fixed(n: number) {
    return this.u32(Math.round(n * 0x10000) >>> 0);
  }
  tag(tag: string) {
    for (const char of tag) this.u8(char.charCodeAt(0));
    return this;
  }
  bytes(bytes: ArrayLike<number>) {
    for (let i = 0; i < bytes.length; i++) this.u8(bytes[i]);
    return this;
  }
  zeros(count: number) {
    for (let i = 0; i < count; i++) this.u8(0);
    return this;
  }
  get length() {
    return this.out.length;
  }
  done() {
    return Uint8Array.from(this.out);
  }
}

const GLYPHS = 3;
const NAMES: [number, string][] = [
  [1, 'Stand In Variable'],
  [2, 'Regular'],
  [3, 'StandInVariable'],
  [4, 'Stand In Variable'],
  [6, 'StandInVariable-Regular'],
  [256, 'Weight'],
  [257, 'Light'],
  [258, 'Bold'],
];

function head() {
  return new Writer()
    .u32(0x00010000)
    .u32(0x00010000)
    .u32(0) // checksum adjustment, set last
    .u32(0x5f0f3cf5)
    .u16(0x000b)
    .u16(1000)
    .zeros(16)
    .i16(0)
    .i16(0)
    .i16(600)
    .i16(700)
    .u16(0)
    .u16(8)
    .i16(2)
    .i16(1) // long loca
    .i16(0)
    .done();
}

const hhea = () =>
  new Writer()
    .u32(0x00010000)
    .i16(800)
    .i16(-200)
    .i16(0)
    .u16(600)
    .i16(0)
    .i16(0)
    .i16(550)
    .i16(1)
    .i16(0)
    .i16(0)
    .zeros(8)
    .i16(0)
    .u16(GLYPHS)
    .done();

const maxp = () =>
  new Writer()
    .u32(0x00010000)
    .u16(GLYPHS)
    .u16(4)
    .u16(1)
    .zeros(2 * 2)
    .u16(2)
    .zeros(2 * 8)
    .done();

const hmtx = () =>
  new Writer().u16(500).i16(0).u16(250).i16(0).u16(600).i16(50).done();

function cmap() {
  // Format 4: space → 1, "I" → 2.
  const segments = [
    [0x20, 1],
    [0x49, 2],
  ];
  const ends = [...segments.map(([code]) => code), 0xffff];
  const deltas = [...segments.map(([code, glyph]) => glyph - code), 1];
  const count = ends.length;
  const sub = new Writer()
    .u16(4)
    .u16(14 + count * 8 + 2)
    .u16(0)
    .u16(count * 2)
    .u16(4)
    .u16(1)
    .u16(count * 2 - 4);
  for (const end of ends) sub.u16(end);
  sub.u16(0);
  for (const end of ends) sub.u16(end);
  for (const delta of deltas) sub.i16(delta);
  for (let i = 0; i < count; i++) sub.u16(0);
  return new Writer()
    .u16(0)
    .u16(1)
    .u16(3)
    .u16(1)
    .u32(12)
    .bytes(sub.done())
    .done();
}

/** The bar: four points on its outline, clockwise. */
const BAR = [
  [50, 0],
  [50, 700],
  [150, 700],
  [150, 0],
];

function glyf() {
  const glyph = new Writer()
    .i16(1)
    .i16(50)
    .i16(0)
    .i16(150)
    .i16(700)
    .u16(BAR.length - 1)
    .u16(0);
  for (let i = 0; i < BAR.length; i++) glyph.u8(1);
  let x = 0;
  for (const [px] of BAR) {
    glyph.i16(px - x);
    x = px;
  }
  let y = 0;
  for (const [, py] of BAR) {
    glyph.i16(py - y);
    y = py;
  }
  while (glyph.length % 4) glyph.u8(0);
  return glyph.done();
}

const loca = (barLength: number) =>
  new Writer().u32(0).u32(0).u32(0).u32(barLength).done();

function os2() {
  return new Writer()
    .u16(4)
    .i16(500)
    .u16(400)
    .u16(5)
    .u16(0)
    .zeros(20)
    .i16(0)
    .zeros(10)
    .zeros(16)
    .tag('NONE')
    .u16(0x40)
    .u16(0x20)
    .u16(0x49)
    .i16(800)
    .i16(-200)
    .i16(0)
    .u16(800)
    .u16(200)
    .zeros(8)
    .i16(500)
    .i16(700)
    .u16(0)
    .u16(32)
    .u16(0)
    .done();
}

const post = () =>
  new Writer()
    .u32(0x00030000)
    .u32(0)
    .i16(-100)
    .i16(50)
    .zeros(4 + 16)
    .done();

function name() {
  const strings = NAMES.map(([, text]) => {
    const out: number[] = [];
    for (const char of text) out.push(0, char.charCodeAt(0));
    return out;
  });
  const out = new Writer()
    .u16(0)
    .u16(NAMES.length)
    .u16(6 + NAMES.length * 12);
  let offset = 0;
  NAMES.forEach(([id], i) => {
    out.u16(3).u16(1).u16(0x409).u16(id).u16(strings[i].length).u16(offset);
    offset += strings[i].length;
  });
  for (const string of strings) out.bytes(string);
  return out.done();
}

function fvar() {
  return new Writer()
    .u16(1)
    .u16(0)
    .u16(16)
    .u16(2)
    .u16(1)
    .u16(20)
    .u16(2)
    .u16(8)
    .tag('wght')
    .fixed(100)
    .fixed(400)
    .fixed(900)
    .u16(0)
    .u16(256)
    .u16(257)
    .u16(0)
    .fixed(300)
    .u16(258)
    .u16(0)
    .fixed(700)
    .done();
}

function gvar() {
  // The bar's points 0–3: its right edge (2 and 3) 400 units right at the peak (900).
  const data = new Writer()
    .u8(4) // point count
    .u8(0x03) // four point numbers, as bytes, each from the last
    .bytes([0, 1, 1, 1])
    .u8(0x40 | 0x03) // four x deltas, as words
    .i16(0)
    .i16(0)
    .i16(400)
    .i16(400)
    .u8(0x80 | 0x03) // four y deltas, all zero
    .done();
  const variation = new Writer()
    .u16(1) // one tuple
    .u16(4 + 6) // its data after this header and the tuple's
    .u16(data.length)
    .u16(0x8000 | 0x2000) // its own peak, its own points
    .i16(0x4000) // peak: 1.0
    .bytes(data);
  while (variation.length % 2) variation.u8(0);
  const glyph = variation.done();
  const start = 20 + (GLYPHS + 1) * 4;
  return new Writer()
    .u16(1)
    .u16(0)
    .u16(1)
    .u16(0)
    .u32(start)
    .u16(GLYPHS)
    .u16(1) // long offsets
    .u32(start)
    .u32(0)
    .u32(0)
    .u32(0)
    .u32(glyph.length)
    .bytes(glyph)
    .done();
}

const sum = (bytes: Uint8Array) => {
  let total = 0;
  for (let i = 0; i < bytes.length; i += 4) {
    total =
      (total +
        ((bytes[i] << 24) |
          ((bytes[i + 1] ?? 0) << 16) |
          ((bytes[i + 2] ?? 0) << 8) |
          (bytes[i + 3] ?? 0))) >>>
      0;
  }
  return total;
};

/** The font's bytes: a TrueType file a browser and opentype.js read. */
export function variableFontFile(): ArrayBuffer {
  const bar = glyf();
  const tables: Table[] = [
    { tag: 'OS/2', bytes: os2() },
    { tag: 'cmap', bytes: cmap() },
    { tag: 'fvar', bytes: fvar() },
    { tag: 'glyf', bytes: bar },
    { tag: 'gvar', bytes: gvar() },
    { tag: 'head', bytes: head() },
    { tag: 'hhea', bytes: hhea() },
    { tag: 'hmtx', bytes: hmtx() },
    { tag: 'loca', bytes: loca(bar.length) },
    { tag: 'maxp', bytes: maxp() },
    { tag: 'name', bytes: name() },
    { tag: 'post', bytes: post() },
  ];
  const count = tables.length;
  const power = 2 ** Math.floor(Math.log2(count));
  const file = new Writer()
    .u32(0x00010000)
    .u16(count)
    .u16(power * 16)
    .u16(Math.log2(power))
    .u16(count * 16 - power * 16);
  let offset = 12 + count * 16;
  for (const table of tables) {
    file
      .tag(table.tag)
      .u32(sum(table.bytes))
      .u32(offset)
      .u32(table.bytes.length);
    offset += Math.ceil(table.bytes.length / 4) * 4;
  }
  const headAt: number[] = [];
  for (const table of tables) {
    if (table.tag === 'head') headAt.push(file.length);
    file.bytes(table.bytes);
    while (file.length % 4) file.u8(0);
  }
  const bytes = file.done();
  const adjustment = (0xb1b0afba - sum(bytes)) >>> 0;
  new DataView(bytes.buffer).setUint32(headAt[0] + 8, adjustment);
  return bytes.buffer;
}
