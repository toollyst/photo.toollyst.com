/*
 * Worker only. The rank filter's shaders (`rank-planes.ts`, which says how
 * they go together). A window's values are looked at bit by bit, 32 pixels
 * to a word: each pixel's key (its value in steps, from the least one
 * counted on) is laid out as planes, a word of each bit.
 */

/** Steps of a value: 16 a level, so whole levels are whole steps. */
export const STEPS = 255 * 16;

/** WGSL for each number below `count`, written out: an array a loop walks would be kept in memory, not in registers. */
const each = (count: number, code: (i: number) => string, by = '\n  ') =>
  Array.from({ length: count }, (_, i) => code(i)).join(by);

const PARAMS = /* wgsl */ `
struct Params {
  width: i32,
  height: i32,
  // The first row of the pixels worked out in this band.
  top: i32,
  // Words a row of a plane, and how many planes: a key's bits.
  words: u32,
  planes: u32,
  // The step whose key is 0.
  low: i32,
  radius: i32,
  goal: u32,
  // This run's cells, in \`cells\`.
  first: u32,
  count: u32,
  // 1 when a value past the keys is given the last one: an answer there is to be looked for again.
  clamped: u32,
  // Pixels kept clear left of the picture in each row.
  pad: i32,
}
`;

const STEP_OF = /* wgsl */ `
fn step_of(v: f32) -> i32 { return i32(round(clamp(v * ${STEPS}.0, -2e9, 2e9))); }
fn key_of(step: i32) -> u32 {
  let most = 0xffffffffu >> (32u - params.planes);
  return select(min(bitcast<u32>(step) - bitcast<u32>(params.low), most), 0u, step < params.low);
}
`;

/** What the picture holds past the keys, kept once for every band. */
const FOUND = /* wgsl */ `
struct Found {
  // The greatest step, and the least one's opposite; 0 is always between.
  most: atomic<i32>,
  least: atomic<i32>,
  // A bit for each cell with an answer past the keys.
  again: array<atomic<u32>>,
}
`;

/** How a pass over tiles keeps the keys themselves too: 16 bits each, two to a word, or 32. */
export type KeyBits = 16 | 32;

/**
 * Rows of planes at once: a word of 32 pixels, all three channels, a
 * thread. How many planes is written into it, so they are in registers.
 */
export const planesCode = (planes: number, keys: KeyBits | null) => /* wgsl */ `
${PARAMS}${FOUND}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: Params;
@group(0) @binding(2) var<storage, read_write> bits: array<u32>;
@group(0) @binding(3) var<storage, read_write> found: Found;
${keys ? '@group(0) @binding(8) var<storage, read_write> keys: array<u32>;' : ''}
var<workgroup> most: atomic<i32>;
var<workgroup> least: atomic<i32>;
${STEP_OF}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let row = (id.y * params.words + id.x) * 3u;
  let y = clamp(params.top - params.radius + i32(id.y), 0, params.height - 1);
  if (id.x < params.words) {
    var planes = array<vec3u, ${planes}>();
    var held = vec3u(0u);
    var high = vec3i(0);
    var low = vec3i(0);
    for (var i = 0u; i < 32u; i++) {
      let x = clamp(i32(id.x * 32u + i) - params.pad, 0, params.width - 1);
      let c = textureLoad(input, vec2i(x, y), 0);
      let step = vec3i(step_of(c.r), step_of(c.g), step_of(c.b));
      high = max(high, step);
      low = max(low, -step);
      let key = vec3u(key_of(step.r), key_of(step.g), key_of(step.b));
      for (var b = 0u; b < ${planes}u; b++) {
        planes[b] |= ((key >> vec3u(b)) & vec3u(1u)) << vec3u(i);
      }
      ${
        keys === 32
          ? 'for (var c = 0u; c < 3u; c++) { keys[(row + c) * 32u + i] = key[c]; }'
          : ''
      }
      ${
        keys === 16
          ? `if ((i & 1u) == 0u) { held = key; } else {
        let two = (held & vec3u(0xffffu)) | (key << vec3u(16u));
        for (var c = 0u; c < 3u; c++) { keys[(row + c) * 16u + (i >> 1u)] = two[c]; }
      }`
          : ''
      }
    }
    for (var c = 0u; c < 3u; c++) {
      for (var b = 0u; b < ${planes}u; b++) {
        bits[(row + c) * ${planes}u + b] = planes[b][c];
      }
    }
    atomicMax(&most, max(high.r, max(high.g, high.b)));
    atomicMax(&least, max(low.r, max(low.g, low.b)));
  }
  workgroupBarrier();
  if (lane == 0u) {
    atomicMax(&found.most, atomicLoad(&most));
    atomicMax(&found.least, atomicLoad(&least));
  }
}
`;

/** Pixels of a cell: 32 across, a SIMD group's words the same. */
export const NEAR_CELL = [32, 4] as const;

/**
 * A window of up to 31 rows of 31: its bits a word a row, in registers.
 * From the highest bit down, the values with a 0 there are counted; the
 * rank says which half it is in, and the other half's bits go. A thread
 * takes `abreast` pixels side by side, whose windows lie in the same word.
 */
export const nearCode = (reach: number, abreast: number) => {
  const rows = 2 * reach + 1;
  return /* wgsl */ `
${PARAMS}${FOUND}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: Params;
@group(0) @binding(2) var<storage, read> bits: array<u32>;
@group(0) @binding(3) var<storage, read_write> found: Found;
@group(0) @binding(4) var<storage, read> cells: array<u32>;
@group(0) @binding(5) var output: texture_storage_2d<rgba32float, write>;
var<private> stride: u32;
var<private> next: u32;
// The window's row \`j\` of a plane, its first pixel the lowest bit.
fn row_of(at: u32, j: u32, shift: u32) -> u32 {
  let i = at + j * stride;
  return (bits[i] >> shift) | ((bits[i + next] << 1u) << (31u - shift));
}
@compute @workgroup_size(${NEAR_CELL[0] / abreast}, ${NEAR_CELL[1]})
fn main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) here: vec3u) {
  let cell = cells[params.first + group.x];
  let x = i32((cell & 0xffffu) * ${NEAR_CELL[0]}u + here.x * ${abreast}u);
  let y = i32((cell >> 16u) * ${NEAR_CELL[1]}u + here.y);
  if (x >= params.width || y >= params.height) { return; }
  let side = u32(2 * params.radius + 1);
  next = 3u * params.planes;
  stride = params.words * next;
  let left = u32(x + params.pad - params.radius);
  let shift = left & 31u;
  let last = 0xffffffffu >> (32u - params.planes);
  let row = (1u << side) - 1u;
  var past = false;
  ${each(abreast, (n) => `var made${n} = vec4f(0.0);`)}
  for (var c = 0u; c < 3u; c++) {
    let home = u32(y - params.top) * stride + ((left >> 5u) * 3u + c) * params.planes;
    ${each(
      abreast,
      (n) => `var rank${n} = params.goal;
    var key${n} = 0u;
    ${each(rows, (j) => `var a${n}_${j} = select(0u, row << ${n}u, ${j}u < side);`, '\n    ')}`,
      '\n    ',
    )}
    for (var b = params.planes; b > 0u; b--) {
      let at = home + b - 1u;
      ${each(rows, (j) => `let w${j} = ~row_of(at, ${j}u, shift);`, '\n      ')}
      ${each(
        abreast,
        (n) => `{
        let zeros = ${each(rows, (j) => `countOneBits(a${n}_${j} & w${j})`, ' + ')};
        let one = rank${n} >= zeros;
        rank${n} -= select(0u, zeros, one);
        key${n} = (key${n} << 1u) | select(0u, 1u, one);
        let turn = select(0u, 0xffffffffu, one);
        ${each(rows, (j) => `a${n}_${j} &= w${j} ^ turn;`, ' ')}
      }`,
        '\n      ',
      )}
    }
    ${each(
      abreast,
      (n) => `past |= key${n} == 0u || key${n} == last;
    made${n}[c] = f32(params.low + bitcast<i32>(key${n})) / ${STEPS}.0;`,
      '\n    ',
    )}
  }
  ${each(
    abreast,
    (n) => `if (x + ${n} < params.width) {
    let to = vec2i(x + ${n}, y);
    made${n}.a = textureLoad(input, to, 0).a;
    textureStore(output, to, made${n});
  }`,
  )}
  if (past && params.clamped == 1u) {
    let i = params.first + group.x;
    atomicOr(&found.again[i >> 5u], 1u << (i & 31u));
  }
}
`;
};

/** Pixels of a tile, each way. */
export const TILE = 8;

/**
 * What a tile's three passes keep for each channel, up to \`reach\` px. The
 * tile's windows together cover a region of \`side\` × \`side\`; an answer
 * is one of \`listed\` middle ranks of it.
 */
export function tileLayout(reach: number) {
  const side = 2 * reach + TILE;
  const listed = side * side - (2 * reach + 1) ** 2 + 1;
  /** Words a row of the region touches, wherever it starts. */
  const across = Math.ceil((side + 31) / 32);
  /** Words of the region a lane has. */
  const own = Math.ceil((side * across) / TILE ** 2);
  const rowsAt = 2;
  const wordsAt = rowsAt + side + 1;
  const passedAt = wordsAt + side * across;
  return {
    side,
    across,
    own,
    /** Words of a plane of the listed values, read four at a time. */
    words: Math.ceil(listed / 128) * 4,
    /** The head: the least listed key and the bits of the rest, the values listed before each row, the region's words of them, and each pixel's values passed over. */
    rowsAt,
    wordsAt,
    passedAt,
    head: passedAt + TILE ** 2,
  };
}
/** Planes of the listed values: a key's, then which of the tile's pixels have each in their windows, by column and by row. */
export const listedPlanes = (keys: KeyBits) => keys + 2 * TILE;

const BIT_PLACES = /* wgsl */ `
// Where a mask's bit of place n is.
fn place_of(mask: u32, n: u32) -> u32 {
  var at = 0u;
  var left = n;
  for (var half = 16u; half > 0u; half >>= 1u) {
    let below = countOneBits((mask >> at) & ((1u << half) - 1u));
    if (left >= below) { left -= below; at += half; }
  }
  return at;
}
fn bits_below(n: i32) -> u32 {
  if (n <= 0) { return 0u; }
  if (n >= 32) { return 0xffffffffu; }
  return (1u << u32(n)) - 1u;
}
`;

const TURNS = [
  [16, '0x0000ffffu'],
  [8, '0x00ff00ffu'],
  [4, '0x0f0f0f0fu'],
  [2, '0x33333333u'],
  [1, '0x55555555u'],
] as const;

/**
 * Words turned on their side, `name`0 on: bit b of word i is bit i of
 * word b. Of 32, or of 16 holding two of 16 bits each.
 */
const turned = (name: string, count: 16 | 32) =>
  TURNS.filter(([by]) => by < count)
    .map(([by, mask]) =>
      each(
        count,
        (i) =>
          i & by
            ? ''
            : `{ let t = ((${name}${i} >> ${by}u) ^ ${name}${i + by}) & ${mask}; ${name}${i + by} ^= t; ${name}${i} ^= t << ${by}u; }`,
        ' ',
      ),
    )
    .join('\n  ');

export function tileCode(reach: number, keyBits: KeyBits) {
  const { side, across, own, words, rowsAt, wordsAt, passedAt, head } =
    tileLayout(reach);
  const all = side * across;
  const planes = listedPlanes(keyBits);
  /**
   * The least and the greatest value an answer in the tile can be: the
   * region's of rank \`goal\`, and of as many more as it has values than a
   * window. Its lanes share the counting, a bit at a time.
   */
  const search = /* wgsl */ `
${PARAMS}${BIT_PLACES}
@group(0) @binding(1) var<uniform> params: Params;
@group(0) @binding(2) var<storage, read> bits: array<u32>;
@group(0) @binding(4) var<storage, read> cells: array<u32>;
@group(0) @binding(6) var<storage, read_write> heads: array<u32>;
var<workgroup> zeros: array<atomic<u32>, ${3 * 32}>;
var<workgroup> ties: array<atomic<u32>, 6>;
var<workgroup> under: array<u32, ${all}>;
var<workgroup> in_row: array<atomic<u32>, ${3 * side}>;
// The values under the listed ones: of the rows every window has, all and
// in the columns each column of pixels leaves out, and of the other rows.
var<workgroup> core: array<atomic<u32>, 15>;
var<workgroup> ends: array<vec2u, ${2 * (TILE - 1)}>;
// As many of a mask's bits as \`n\`, the first ones.
fn first_of(mask: u32, n: i32) -> u32 {
  if (n <= 0) { return 0u; }
  if (n >= i32(countOneBits(mask))) { return mask; }
  return mask & ((1u << place_of(mask, u32(n))) - 1u);
}
@compute @workgroup_size(${TILE}, ${TILE})
fn main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) here: vec3u, @builtin(local_invocation_index) lane: u32) {
  let cell = cells[params.first + group.x];
  let r = params.radius;
  let rows = u32(2 * r + ${TILE});
  let window = 2 * r + 1;
  let left = i32((cell & 0xffffu) * ${TILE}u) + params.pad - r;
  let off = left & 31;
  let top = u32(i32((cell >> 16u) * ${TILE}u) - params.top);
  ${each(
    own,
    (k) => `let at${k} = lane * ${own}u + ${k}u;
  let row${k} = at${k} / ${across}u;
  let has${k} = row${k} < rows;
  let from${k} = i32(at${k} % ${across}u) * 32 - off;
  let mask${k} = select(0u, bits_below(2 * r + ${TILE} - from${k}) & ~bits_below(-from${k}), has${k});
  let home${k} = ((min(top + row${k}, top + rows - 1u) * params.words + u32(left >> 5u) + at${k} % ${across}u) * 3u) * params.planes;`,
  )}
  let spare = rows * rows - u32(window * window);
  for (var c = 0u; c < 3u; c++) {
    let to = (group.x * 3u + c) * ${head}u;
    var rank = vec2u(params.goal, params.goal + spare);
    var key = vec2u(0u);
    ${each(own, (k) => `var is${k} = vec2u(mask${k}); var lt${k} = vec2u(0u);`, '\n    ')}
    // While both have had the same bits, one count does for both.
    var same = true;
    for (var b = params.planes; b > 0u; b--) {
      ${each(own, (k) => `let v${k} = ~bits[home${k} + c * params.planes + b - 1u];`, '\n      ')}
      var mine = ${each(own, (k) => `countOneBits(is${k}.x & v${k})`, ' + ')};
      if (!same) { mine |= (${each(own, (k) => `countOneBits(is${k}.y & v${k})`, ' + ')}) << 16u; }
      let slot = c * 32u + b - 1u;
      atomicAdd(&zeros[slot], mine);
      workgroupBarrier();
      let both = atomicLoad(&zeros[slot]);
      let below = vec2u(both & 0xffffu, select(both >> 16u, both, same));
      let one = rank >= below;
      rank -= select(vec2u(0u), below, one);
      key = (key << vec2u(1u)) | select(vec2u(0u), vec2u(1u), one);
      same = same && one.x == one.y;
      let turn = select(vec2u(0u), vec2u(0xffffffffu), one);
      ${each(own, (k) => `lt${k} |= is${k} & vec2u(v${k}) & turn; is${k} &= vec2u(v${k}) ^ turn;`, '\n      ')}
    }
    if (lane == 0u) { heads[to] = key.x; heads[to + 1u] = 32u - countLeadingZeros(key.y - key.x); }
    // Among equal values any order will do: the one they are counted in.
    let bound = vec2i(rank) + vec2i(0, 1);
    ${each(
      own,
      (k) => `if (has${k}) {
      let before = vec2i(
        i32(atomicAdd(&ties[c * 2u], countOneBits(is${k}.x))),
        i32(atomicAdd(&ties[c * 2u + 1u], countOneBits(is${k}.y))),
      );
      let less = lt${k}.x | first_of(is${k}.x, bound.x - before.x);
      let mine = (lt${k}.y | first_of(is${k}.y, bound.y - before.y)) & ~less;
      under[at${k}] = less;
      heads[to + ${wordsAt}u + at${k}] = mine;
      atomicAdd(&in_row[c * ${side}u + row${k}], countOneBits(mine));
    } else if (at${k} < ${all}u) { heads[to + ${wordsAt}u + at${k}] = 0u; }`,
      '\n    ',
    )}
    workgroupBarrier();
    var before = 0u;
    var counted = 0u;
    for (var row = lane; row <= ${side}u; row += ${TILE ** 2}u) {
      for (; counted < row; counted++) { before += atomicLoad(&in_row[c * ${side}u + counted]); }
      heads[to + ${rowsAt}u + row] = before;
      if (row >= rows) { continue; }
      let line = array<u32, ${across + 1}>(${each(across, (w) => `under[row * ${across}u + ${w}u]`, ', ')}, 0u);
      let less = ${each(across, (w) => `countOneBits(line[${w}])`, ' + ')};
      let l = u32(off);
      let e = u32(off + window);
      let lefts = ((line[l >> 5u] >> (l & 31u)) | ((line[(l >> 5u) + 1u] << 1u) << (31u - (l & 31u)))) & ${2 ** (TILE - 1) - 1}u;
      let rights = ((line[e >> 5u] >> (e & 31u)) | ((line[min((e >> 5u) + 1u, ${across}u)] << 1u) << (31u - (e & 31u)))) & ${2 ** (TILE - 1) - 1}u;
      // Four bits a column of pixels: those its windows leave out.
      var out = 0u;
      for (var i = 0u; i < ${TILE}u; i++) {
        out |= (countOneBits(lefts & ((1u << i) - 1u)) + countOneBits(rights >> i)) << (i * 4u);
      }
      if (row < ${TILE - 1}u) { ends[row] = vec2u(less, out); }
      else if (row >= u32(window)) { ends[row - u32(window) + ${TILE - 1}u] = vec2u(less, out); }
      else {
        atomicAdd(&core[c * 5u + 4u], less);
        for (var i = 0u; i < 4u; i++) {
          atomicAdd(&core[c * 5u + i], ((out >> (i * 8u)) & 15u) | (((out >> (i * 8u + 4u)) & 15u) << 16u));
        }
      }
    }
    workgroupBarrier();
    var passed = atomicLoad(&core[c * 5u + 4u]) - ((atomicLoad(&core[c * 5u + (here.x >> 1u)]) >> ((here.x & 1u) * 16u)) & 0xffffu);
    for (var i = here.y; i < here.y + ${TILE - 1}u; i++) {
      passed += ends[i].x - ((ends[i].y >> (here.x * 4u)) & 15u);
    }
    heads[to + ${passedAt}u + lane] = passed;
    workgroupBarrier();
  }
}
`;
  /** 32 of the values listed, in the order of their rows, turned on their side: a thread a word. */
  const gather = /* wgsl */ `
${PARAMS}${BIT_PLACES}
@group(0) @binding(1) var<uniform> params: Params;
@group(0) @binding(4) var<storage, read> cells: array<u32>;
@group(0) @binding(6) var<storage, read> heads: array<u32>;
@group(0) @binding(7) var<storage, read_write> lists: array<u32>;
@group(0) @binding(8) var<storage, read> keys: array<u32>;
// Which of a tile's pixels along a side have this column or row of the region in their windows.
fn seen_by(at: i32) -> u32 {
  return (${2 ** TILE - 1}u >> u32(max(0, ${TILE - 1} - at))) & (${2 ** TILE - 1}u << u32(max(0, at - 2 * params.radius)));
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let one = id.x;
  if (one >= params.count * ${3 * words}u) { return; }
  let which = one / ${words}u;
  let word = one % ${words}u;
  let cell = cells[params.first + which / 3u];
  let left = u32(i32((cell & 0xffffu) * ${TILE}u) + params.pad - params.radius);
  let off = i32(left & 31u);
  let line = ((u32(i32((cell >> 16u) * ${TILE}u) - params.top) * params.words + (left >> 5u)) * 3u + which % 3u) * ${keyBits}u;
  let home = which * ${head}u;
  let low = heads[home];
  // The row this word's first value is in, then its place there.
  var row = 0u;
  for (var leap = 64u; leap > 0u; leap >>= 1u) {
    if (row + leap < ${side}u && heads[home + ${rowsAt}u + row + leap] <= word * 32u) { row += leap; }
  }
  var skip = word * 32u - heads[home + ${rowsAt}u + row];
  var at = row * ${across}u;
  var left_on = heads[home + ${wordsAt}u + at];
  loop {
    let n = countOneBits(left_on);
    if (skip < n) { left_on &= ~((1u << place_of(left_on, skip)) - 1u); break; }
    skip -= n;
    at++;
    if (at >= ${all}u) { left_on = 0u; break; }
    left_on = heads[home + ${wordsAt}u + at];
  }
  // Where they all are first, then every key read at once.
  var places = array<u32, 32>();
  for (var i = 0u; i < 32u;) {
    if (left_on == 0u) {
      at++;
      if (at >= ${all}u) { break; }
      left_on = heads[home + ${wordsAt}u + at];
      continue;
    }
    places[i] = 0x80000000u | (at << 5u) | firstTrailingBit(left_on);
    left_on &= left_on - 1u;
    i++;
  }
  ${each(
    32,
    (i) => `let p${i} = places[${i}];
  let y${i} = ((p${i} >> 5u) & 0xffffu) / ${across}u;
  let x${i} = (((p${i} >> 5u) & 0xffffu) % ${across}u) * 32u + (p${i} & 31u);
  let k${i} = keys[line + (y${i} * params.words + (x${i} >> 5u)) * ${3 * keyBits}u + ${keyBits === 16 ? `((x${i} & 31u) >> 1u)` : `(x${i} & 31u)`}];`,
  )}
  ${each(32, (i) => {
    const seen = `seen_by(i32(x${i}) - off) | (seen_by(i32(y${i})) << ${TILE}u)`;
    return keyBits === 16
      ? `var t${i} = select(0u, (((k${i} >> ((x${i} & 1u) * 16u)) & 0xffffu) - low) | ((${seen}) << 16u), p${i} != 0u);`
      : `var t${i} = select(0u, k${i} - low, p${i} != 0u); let s${i} = select(0u, ${seen}, p${i} != 0u);`;
  })}
  ${turned('t', 32)}
  ${
    keyBits === 16
      ? ''
      : `${each(16, (i) => `var u${i} = s${i} | (s${i + 16} << 16u);`, ' ')}
  ${turned('u', 16)}`
  }
  // A plane's words side by side: a pixel reads them together.
  let to = which * ${words * planes}u + word;
  ${each(planes, (b) => `lists[to + ${b * words}u] = ${b < 32 ? `t${b}` : `u${b - 32}`};`)}
}
`;
  const fours = words / 4;
  /** Each pixel's own among the values listed that its window has, bit by bit. */
  const pick = /* wgsl */ `
${PARAMS}${FOUND}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: Params;
@group(0) @binding(3) var<storage, read_write> found: Found;
@group(0) @binding(4) var<storage, read> cells: array<u32>;
@group(0) @binding(5) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(6) var<storage, read> heads: array<u32>;
@group(0) @binding(7) var<storage, read> lists: array<vec4u>;
@compute @workgroup_size(${TILE}, ${TILE})
fn main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) here: vec3u, @builtin(local_invocation_index) lane: u32) {
  let cell = cells[params.first + group.x];
  let to = vec2i(vec2u(cell & 0xffffu, cell >> 16u) * ${TILE}u + here.xy);
  if (to.x >= params.width || to.y >= params.height) { return; }
  let last = 0xffffffffu >> (32u - params.planes);
  var made = vec4f(0.0, 0.0, 0.0, textureLoad(input, to, 0).a);
  var past = false;
  for (var c = 0u; c < 3u; c++) {
    let which = group.x * 3u + c;
    let home = which * ${fours * planes}u;
    let columns = home + (${keyBits}u + here.x) * ${fours}u;
    let rows = home + (${keyBits + TILE}u + here.y) * ${fours}u;
    var place = params.goal - heads[which * ${head}u + ${passedAt}u + lane];
    ${each(fours, (w) => `var a${w} = lists[columns + ${w}u] & lists[rows + ${w}u];`, '\n    ')}
    var key = 0u;
    for (var b = heads[which * ${head}u + 1u]; b > 0u; b--) {
      let at = home + (b - 1u) * ${fours}u;
      ${each(fours, (w) => `let w${w} = ~lists[at + ${w}u];`, ' ')}
      let below = dot(${each(fours, (w) => `countOneBits(a${w} & w${w})`, ' + ')}, vec4u(1u));
      let one = place >= below;
      place -= select(0u, below, one);
      key = (key << 1u) | select(0u, 1u, one);
      let turn = select(vec4u(0u), vec4u(0xffffffffu), one);
      ${each(fours, (w) => `a${w} &= w${w} ^ turn;`, ' ')}
    }
    key += heads[which * ${head}u];
    past |= key == 0u || key == last;
    made[c] = f32(params.low + bitcast<i32>(key)) / ${STEPS}.0;
  }
  textureStore(output, to, made);
  if (past && params.clamped == 1u) {
    let i = params.first + group.x;
    atomicOr(&found.again[i >> 5u], 1u << (i & 31u));
  }
}
`;
  return { search, gather, pick };
}
