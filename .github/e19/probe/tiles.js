// The median by tiles of 8 × 8 pixels: the region their windows cover holds
// each answer among a few middle ranks; those are listed, and each pixel
// finds its own among the ones in its window, bit by bit.
globalThis.tiles = (() => {
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const each = (n, f, join = '\n') => range(n).map(f).join(join);
  const PARAMS = `struct P { width:i32, height:i32, top:i32, rows:i32, words:u32, pad:i32, low:i32, goal:u32 }`;
  const S = 8;
  const code = (r, B) => {
    const side = 2 * r + 1; // a window's
    const L = 2 * r + S; // the region's
    const spare = L * L - side * side;
    const NW = Math.ceil((spare + 1) / 32);
    const A = Math.ceil((L + 31) / 32);
    const m = Math.ceil((L * A) / 64);
    return `
${PARAMS}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> bits: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;
var<workgroup> total: array<atomic<u32>, ${3 * B}>;
var<workgroup> block: array<u32, 64>;
var<workgroup> under: array<u32, ${L * A}>;
var<workgroup> starts: array<u32, ${L + 1}>;
var<workgroup> list: array<u32, ${NW * 32}>;
var<workgroup> ring: array<atomic<u32>, ${14 * NW}>;
var<workgroup> dropped: array<u32, ${8 * NW}>;
var<workgroup> within: array<u32, ${8 * NW}>;
var<workgroup> core: array<atomic<u32>, 5>;
var<workgroup> ends: array<vec2u, 14>;
fn first_of(mask: u32, n: i32) -> u32 {
  if (n <= 0) { return 0u; }
  if (n >= i32(countOneBits(mask))) { return mask; }
  // The place of bit n: all below it.
  var at = 0u; var left = u32(n);
  for (var half = 16u; half > 0u; half >>= 1u) {
    let c = countOneBits((mask >> at) & ((1u << half) - 1u));
    if (left >= c) { left -= c; at += half; }
  }
  return mask & ((1u << at) - 1u);
}
fn below_bits(n: i32) -> u32 { if (n <= 0) { return 0u; } if (n >= 32) { return 0xffffffffu; } return (1u << u32(n)) - 1u; }
fn key_at(x: i32, y: i32, c: u32) -> u32 {
  let v = i32(round(clamp(textureLoad(input, clamp(vec2i(x, y), vec2i(0), vec2i(p.width - 1, p.height - 1)), 0)[c] * 4080.0, -2e9, 2e9)));
  return select(min(bitcast<u32>(v) - bitcast<u32>(p.low), ${B === 32 ? '0xffffffffu' : `${2 ** B - 1}u`}), 0u, v < p.low);
}
@compute @workgroup_size(8, 8)
fn main(@builtin(workgroup_id) tile: vec3u, @builtin(local_invocation_id) here: vec3u, @builtin(local_invocation_index) lane: u32) {
  let x0 = i32(tile.x) * 8; let y0 = i32(tile.y) * 8;
  let left = x0 - ${r} + p.pad;
  let off = left & 31;
  let first = u32(left >> 5u);
  let own = lane * ${m}u;
  ${each(
    m,
    (
      k,
    ) => `let at${k} = own + ${k}u; let row${k} = at${k} / ${A}u; let w${k} = at${k} % ${A}u;
  let mask${k} = select(0u, below_bits(off + ${L} - i32(w${k}) * 32) & ~below_bits(off - i32(w${k}) * 32), at${k} < ${L * A}u);
  let home${k} = ((min(u32(y0) + row${k}, u32(p.rows) + ${2 * r + 7}u) * p.words + first + w${k}) * 3u) * ${B}u;`,
  )}
  var made = vec4f(0.0);
  for (var c = 0u; c < 3u; c++) {
    if (c > 0u) {
      for (var i = lane; i < ${14 * NW}u; i += 64u) { atomicStore(&ring[i], 0u); }
      if (lane < 5u) { atomicStore(&core[lane], 0u); }
      workgroupBarrier();
    }
    // The region's values of the least and the most rank an answer can have.
    var rank = vec2u(p.goal, p.goal + ${spare}u);
    var key = vec2u(0u);
    ${each(m, (k) => `var is${k} = vec2u(mask${k}); var lt${k} = vec2u(0u);`)}
    for (var b = ${B}u; b > 0u; b--) {
      ${each(m, (k) => `let z${k} = is${k} & vec2u(~bits[home${k} + c * ${B}u + b - 1u]);`)}
      let mine = ${each(m, (k) => `countOneBits(z${k})`, ' + ')};
      let slot = c * ${B}u + b - 1u;
      atomicAdd(&total[slot], mine.x | (mine.y << 16u));
      workgroupBarrier();
      let all = atomicLoad(&total[slot]);
      let zeros = vec2u(all & 0xffffu, all >> 16u);
      let one = rank >= zeros;
      rank -= select(vec2u(0u), zeros, one);
      key = (key << vec2u(1u)) | select(vec2u(0u), vec2u(1u), one);
      ${each(m, (k) => `lt${k} |= select(vec2u(0u), z${k}, one); is${k} = select(z${k}, is${k} ^ z${k}, one);`)}
    }
    // Among the same values the earlier ones are the lesser.
    block[lane] = ${each(m, (k) => `countOneBits(is${k}.x) + (countOneBits(is${k}.y) << 16u)`, ' + ')};
    workgroupBarrier();
    var before = 0u;
    for (var i = 0u; i < lane; i++) { before += block[i]; }
    var even = vec2i(rank) + vec2i(0, 1) - vec2i(vec2u(before & 0xffffu, before >> 16u));
    ${each(
      m,
      (k) => `let under${k} = lt${k}.x | first_of(is${k}.x, even.x);
    let on${k} = (lt${k}.y | first_of(is${k}.y, even.y)) & ~under${k};
    even -= vec2i(countOneBits(is${k}));
    if (at${k} < ${L * A}u) { under[at${k}] = under${k}; }`,
    )}
    workgroupBarrier();
    block[lane] = ${each(m, (k) => `countOneBits(on${k})`, ' + ')};
    workgroupBarrier();
    var q = 0u;
    for (var i = 0u; i < lane; i++) { q += block[i]; }
    if (lane == 0u) { starts[${L}] = ${spare + 1}u; }
    ${each(
      m,
      (k) => `{
      if (w${k} == 0u && at${k} < ${L * A}u) { starts[row${k}] = q; }
      var left_on = on${k};
      while (left_on != 0u) {
        let t = firstTrailingBit(left_on);
        left_on &= left_on - 1u;
        let column = i32(w${k} * 32u + t) - off;
        list[q] = key_at(x0 - ${r} + column, p.top + y0 - ${r} + i32(row${k}), c) - key.x;
        if (column < 7) { atomicOr(&ring[u32(column) * ${NW}u + (q >> 5u)], 1u << (q & 31u)); }
        if (column > ${2 * r}) { atomicOr(&ring[u32(column - ${2 * r + 1 - 7}) * ${NW}u + (q >> 5u)], 1u << (q & 31u)); }
        q++;
      }
    }`,
    )}
    workgroupBarrier();
    // How many values under the listed ones each row has, and in the columns a window leaves out.
    for (var row = lane; row < ${L}u; row += 64u) {
      ${each(A, (w) => `let u${w} = under[row * ${A}u + ${w}u];`, ' ')}
      let all = ${each(A, (w) => `countOneBits(u${w})`, ' + ')};
      let words = array<u32, ${A + 1}>(${each(A, (w) => `u${w}`, ', ')}, 0u);
      let l = u32(off); let e = u32(off + ${side});
      let lefts = ((words[l >> 5u] >> (l & 31u)) | ((words[(l >> 5u) + 1u] << 1u) << (31u - (l & 31u)))) & 127u;
      let rights = ((words[e >> 5u] >> (e & 31u)) | ((words[min((e >> 5u) + 1u, ${A}u)] << 1u) << (31u - (e & 31u)))) & 127u;
      var out = 0u;
      for (var i = 0u; i < 8u; i++) { out |= (countOneBits(lefts & ((1u << i) - 1u)) + countOneBits(rights >> i)) << (i * 4u); }
      if (row < 7u) { ends[row] = vec2u(all, out); }
      else if (row > ${2 * r}u) { ends[row - ${2 * r + 1 - 7}u] = vec2u(all, out); }
      else {
        atomicAdd(&core[4], all);
        for (var i = 0u; i < 4u; i++) { atomicAdd(&core[i], ((out >> (i * 8u)) & 15u) | (((out >> (i * 8u + 4u)) & 15u) << 16u)); }
      }
    }
    // The list on its side: a word a bit of 32 keys, in its place.
    let width = 32u - countLeadingZeros(key.y - key.x);
    if (lane < ${NW}u) {
      for (var half = 0u; half * 16u < width; half++) {
        let shift = half * 16u;
        ${each(16, (j) => `var t${j} = ((list[lane * 32u + ${j}u] >> shift) & 0xffffu) | ((list[lane * 32u + ${j + 16}u] >> shift) << 16u);`)}
        ${[8, 4, 2, 1]
          .map((j, s) => {
            const mask = [
              '0x00ff00ffu',
              '0x0f0f0f0fu',
              '0x33333333u',
              '0x55555555u',
            ][s];
            return range(16)
              .filter((i) => !(i & j))
              .map(
                (i) =>
                  `{ let t = ((t${i} >> ${j}u) ^ t${i + j}) & ${mask}; t${i + j} ^= t; t${i} ^= t << ${j}u; }`,
              )
              .join('\n');
          })
          .join('\n')}
        if (half == 0u) {
          // The high halves are still to be read: they wait in the first pass's words.
          if (width > 16u) { ${each(16, (j) => `let h${j} = (list[lane * 32u + ${j}u] >> 16u) | (list[lane * 32u + ${j + 16}u] & 0xffff0000u);`)}
            ${each(16, (j) => `list[lane * 32u + ${j}u] = t${j}; list[lane * 32u + ${j + 16}u] = h${j};`)}
          } else { ${each(16, (j) => `list[lane * 32u + ${j}u] = t${j};`)} }
        } else {
          ${each(16, (j) => `t${j} = list[lane * 32u + ${j + 16}u];`)}
          ${[8, 4, 2, 1]
            .map((j, s) => {
              const mask = [
                '0x00ff00ffu',
                '0x0f0f0f0fu',
                '0x33333333u',
                '0x55555555u',
              ][s];
              return range(16)
                .filter((i) => !(i & j))
                .map(
                  (i) =>
                    `{ let t = ((t${i} >> ${j}u) ^ t${i + j}) & ${mask}; t${i + j} ^= t; t${i} ^= t << ${j}u; }`,
                )
                .join('\n');
            })
            .join('\n')}
          ${each(16, (j) => `list[lane * 32u + ${j + 16}u] = t${j};`)}
        }
      }
      // Of each column of pixels: the listed values its windows leave out.
      var gone = ${each(7, (k) => `atomicLoad(&ring[${(7 + k) * NW}u + lane])`, ' | ')};
      dropped[lane] = gone;
      for (var i = 1u; i < 8u; i++) {
        gone = 0u;
        for (var k = 0u; k < i; k++) { gone |= atomicLoad(&ring[k * ${NW}u + lane]); }
        for (var k = i; k < 7u; k++) { gone |= atomicLoad(&ring[(7u + k) * ${NW}u + lane]); }
        dropped[i * ${NW}u + lane] = gone;
      }
      for (var j = 0u; j < 8u; j++) {
        within[j * ${NW}u + lane] = below_bits(i32(starts[j + ${side}u]) - i32(lane * 32u)) & ~below_bits(i32(starts[j]) - i32(lane * 32u));
      }
    }
    workgroupBarrier();
    // This pixel's own: its rank among the listed values in its window.
    let packed = atomicLoad(&core[here.x >> 1u]);
    var passed = atomicLoad(&core[4]) - ((packed >> ((here.x & 1u) * 16u)) & 0xffffu);
    for (var i = here.y; i < here.y + 7u; i++) {
      let row = ends[i];
      passed += row.x - ((row.y >> (here.x * 4u)) & 15u);
    }
    var place = p.goal - passed;
    ${each(NW, (w) => `var a${w} = within[here.y * ${NW}u + ${w}u] & ~dropped[here.x * ${NW}u + ${w}u];`)}
    var found = 0u;
    for (var b = width; b > 0u; b--) {
      ${each(NW, (w) => `let z${w} = a${w} & ~list[${w * 32}u + b - 1u];`)}
      let n = ${each(NW, (w) => `countOneBits(z${w})`, ' + ')};
      let one = place >= n;
      place -= select(0u, n, one);
      found = (found << 1u) | select(0u, 1u, one);
      ${each(NW, (w) => `a${w} = select(z${w}, a${w} ^ z${w}, one);`)}
    }
    made[c] = f32(p.low + bitcast<i32>(key.x + found)) / 4080.0;
    workgroupBarrier();
  }
  let at = vec2i(x0 + i32(here.x), y0 + i32(here.y));
  if (at.x >= p.width || at.y >= p.rows) { return; }
  let pixel = at + vec2i(0, p.top);
  made.a = textureLoad(input, pixel, 0).a;
  textureStore(output, pixel, made);
}`;
  };
  // The same with the listed values in order: a pixel walks the ones in its
  // window up to its own.
  const sorted = (r, B, how) => {
    const side = 2 * r + 1;
    const L = 2 * r + S;
    const spare = L * L - side * side;
    const NW = Math.ceil((spare + 1) / 32);
    const A = Math.ceil((L + 31) / 32);
    const m = Math.ceil((L * A) / 64);
    const R = Math.ceil(B / 2);
    const BINS = how.bins ?? 1024;
    const stop = how.stop ?? 99;
    const upto = (k, text) => (k <= stop ? text : '');
    const flip = (j, mask, count) =>
      range(count)
        .filter((i) => !(i & j))
        .map(
          (i) =>
            `{ let t = ((t${i} >> ${j}u) ^ t${i + j}) & ${mask}; t${i + j} ^= t; t${i} ^= t << ${j}u; }`,
        )
        .join('\n');
    return `
${PARAMS}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> bits: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;
var<workgroup> total: array<atomic<u32>, ${3 * R * 4}>;
var<workgroup> ties: array<atomic<u32>, 6>;
var<workgroup> under: array<u32, ${L * A}>;
var<workgroup> bin: array<atomic<u32>, ${BINS}>;
var<workgroup> block: array<u32, 64>;
var<workgroup> list: array<u32, ${NW * 32}>;
var<workgroup> seen: array<atomic<u32>, ${NW * 16}>;
var<workgroup> core: array<atomic<u32>, 5>;
var<workgroup> ends: array<vec2u, 14>;
var<private> alive: array<u32, ${NW}>;
fn first_of(mask: u32, n: i32) -> u32 {
  if (n <= 0) { return 0u; }
  if (n >= i32(countOneBits(mask))) { return mask; }
  return mask & ((1u << place_of(mask, u32(n))) - 1u);
}
// Where the bit of place n is.
fn place_of(mask: u32, n: u32) -> u32 {
  var at = 0u; var left = n;
  for (var half = 16u; half > 0u; half >>= 1u) {
    let c = countOneBits((mask >> at) & ((1u << half) - 1u));
    if (left >= c) { left -= c; at += half; }
  }
  return at;
}
fn below_bits(n: i32) -> u32 { if (n <= 0) { return 0u; } if (n >= 32) { return 0xffffffffu; } return (1u << u32(n)) - 1u; }
fn key_at(x: i32, y: i32, c: u32) -> u32 {
  let v = i32(round(clamp(textureLoad(input, clamp(vec2i(x, y), vec2i(0), vec2i(p.width - 1, p.height - 1)), 0)[c] * 4080.0, -2e9, 2e9)));
  return select(min(bitcast<u32>(v) - bitcast<u32>(p.low), ${B === 32 ? '0xffffffffu' : `${2 ** B - 1}u`}), 0u, v < p.low);
}
// Which of the tile's pixels along a side have this column (or row) in their windows.
fn seen_by(at: i32) -> u32 {
  return (0xffu >> u32(max(0, 7 - at))) & (0xffu << u32(max(0, at - ${2 * r})));
}
@compute @workgroup_size(8, 8)
fn main(@builtin(workgroup_id) tile: vec3u, @builtin(local_invocation_id) here: vec3u, @builtin(local_invocation_index) lane: u32) {
  let x0 = i32(tile.x) * 8; let y0 = i32(tile.y) * 8;
  let left = x0 - ${r} + p.pad;
  let off = left & 31;
  let first = u32(left >> 5u);
  let own = lane * ${m}u;
  ${each(
    m,
    (
      k,
    ) => `let at${k} = own + ${k}u; let row${k} = at${k} / ${A}u; let w${k} = at${k} % ${A}u;
  let mask${k} = select(0u, below_bits(off + ${L} - i32(w${k}) * 32) & ~below_bits(off - i32(w${k}) * 32), at${k} < ${L * A}u);
  let home${k} = ((min(u32(y0) + row${k}, u32(p.rows) + ${2 * r + 7}u) * p.words + first + w${k}) * 3u) * ${B}u;`,
  )}
  var made = vec4f(0.0);
  for (var c = 0u; c < 3u; c++) {
    var rank = vec2u(p.goal, p.goal + ${spare}u);
    var key = vec2u(0u);
    ${each(m, (k) => `var is${k} = vec2u(mask${k}); var lt${k} = vec2u(0u);`)}
    for (var round = 0u; round < ${R}u; round++) {
      let b = ${2 * R - 2}u - 2u * round;
      var few = vec2u(0u); var more = vec2u(0u); var half = vec2u(0u);
      ${each(
        m,
        (
          k,
        ) => `let p${k} = ${B % 2 ? `select(bits[home${k} + c * ${B}u + b + 1u], 0u, round == 0u)` : `bits[home${k} + c * ${B}u + b + 1u]`};
      let q${k} = bits[home${k} + c * ${B}u + b];
      let l${k} = is${k} & vec2u(~p${k}); let h${k} = is${k} & vec2u(p${k});
      few += countOneBits(l${k} & vec2u(~q${k})); half += countOneBits(l${k}); more += countOneBits(h${k} & vec2u(~q${k}));`,
      )}
      let slot = (c * ${R}u + round) * 4u;
      atomicAdd(&total[slot], few.x | (half.x << 16u));
      atomicAdd(&total[slot + 1u], few.y | (half.y << 16u));
      atomicAdd(&total[slot + 2u], more.x | (more.y << 16u));
      workgroupBarrier();
      let one = vec2u(atomicLoad(&total[slot]), atomicLoad(&total[slot + 1u]));
      let two = atomicLoad(&total[slot + 2u]);
      let halves = one >> vec2u(16u);
      let high = rank >= halves;
      rank -= select(vec2u(0u), halves, high);
      let next = select(one & vec2u(0xffffu), vec2u(two & 0xffffu, two >> 16u), high);
      let odd = rank >= next;
      rank -= select(vec2u(0u), next, odd);
      key = (key << vec2u(2u)) | select(vec2u(0u), vec2u(2u), high) | select(vec2u(0u), vec2u(1u), odd);
      let hs = select(vec2u(0u), vec2u(0xffffffffu), high);
      let os = select(vec2u(0u), vec2u(0xffffffffu), odd);
      ${each(m, (k) => `{ let part = select(l${k}, h${k}, high); lt${k} |= (l${k} & hs) | (part & vec2u(~q${k}) & os); is${k} = part & (vec2u(q${k}) ^ ~os); }`)}
    }
    // Among the same values any order will do: the one they come in.
    let bound = vec2i(rank) + vec2i(0, 1);
    let width = 32u - countLeadingZeros(key.y - key.x);
    ${each(
      m,
      (
        k,
      ) => `let even${k} = vec2i(vec2u(atomicAdd(&ties[c * 2u], countOneBits(is${k}.x)), atomicAdd(&ties[c * 2u + 1u], countOneBits(is${k}.y))));
    let under${k} = lt${k}.x | first_of(is${k}.x, bound.x - even${k}.x);
    let on${k} = (lt${k}.y | first_of(is${k}.y, bound.y - even${k}.y)) & ~under${k};
    if (at${k} < ${L * A}u) { under[at${k}] = under${k}; }`,
    )}
    ${upto(
      2,
      `if (width <= ${Math.log2(BINS)}u) {
      ${each(m, (k) =>
        `{ var set = on${k}; while (set != 0u) { let t = firstTrailingBit(set); set &= set - 1u;
        atomicAdd(&bin[key_at(x0 - ${r} + i32(w${k} * 32u + t) - off, p.top + y0 - ${r} + i32(row${k}), c) - key.x], 1u); } }`.replaceAll(
          'set',
          'left_on',
        ),
      )}
    }`,
    )}
    workgroupBarrier();
    ${upto(
      3,
      `for (var row = lane; row < ${L}u; row += 64u) {
      ${each(A, (w) => `let u${w} = under[row * ${A}u + ${w}u];`, ' ')}
      let all = ${each(A, (w) => `countOneBits(u${w})`, ' + ')};
      let words = array<u32, ${A + 1}>(${each(A, (w) => `u${w}`, ', ')}, 0u);
      let l = u32(off); let e = u32(off + ${side});
      let lefts = ((words[l >> 5u] >> (l & 31u)) | ((words[(l >> 5u) + 1u] << 1u) << (31u - (l & 31u)))) & 127u;
      let rights = ((words[e >> 5u] >> (e & 31u)) | ((words[min((e >> 5u) + 1u, ${A}u)] << 1u) << (31u - (e & 31u)))) & 127u;
      var out = 0u;
      for (var i = 0u; i < 8u; i++) { out |= (countOneBits(lefts & ((1u << i) - 1u)) + countOneBits(rights >> i)) << (i * 4u); }
      if (row < 7u) { ends[row] = vec2u(all, out); }
      else if (row > ${2 * r}u) { ends[row - ${2 * r + 1 - 7}u] = vec2u(all, out); }
      else {
        atomicAdd(&core[4], all);
        for (var i = 0u; i < 4u; i++) { atomicAdd(&core[i], ((out >> (i * 8u)) & 15u) | (((out >> (i * 8u + 4u)) & 15u) << 16u)); }
      }
    }`,
    )}
    ${upto(
      4,
      `var sum = 0u;
    for (var i = lane * ${BINS / 64}u; i < lane * ${BINS / 64}u + ${BINS / 64}u; i++) { sum += atomicLoad(&bin[i]); }
    block[lane] = sum;
    workgroupBarrier();
    sum = 0u;
    for (var i = 0u; i < lane; i++) { sum += block[i]; }
    for (var i = lane * ${BINS / 64}u; i < lane * ${BINS / 64}u + ${BINS / 64}u; i++) { let n = atomicLoad(&bin[i]); atomicStore(&bin[i], sum); sum += n; }
    workgroupBarrier();`,
    )}
    ${upto(
      5,
      `${each(m, (k) =>
        `{ var set = on${k}; while (set != 0u) { let t = firstTrailingBit(set); set &= set - 1u;
      let column = i32(w${k} * 32u + t) - off;
      let v = key_at(x0 - ${r} + column, p.top + y0 - ${r} + i32(row${k}), c) - key.x;
      let q = atomicAdd(&bin[select(${BINS - 1}u, v, width <= ${Math.log2(BINS)}u)], 1u);
      list[q] = v;
      atomicOr(&seen[(q >> 5u) * 16u + (q & 15u)], (seen_by(column) | (seen_by(i32(row${k})) << 8u)) << (q & 16u)); } }`.replaceAll(
          'set',
          'left_on',
        ),
      )}
    workgroupBarrier();`,
    )}
    ${upto(
      6,
      `if (lane < ${NW}u) {
      { ${each(16, (j) => `var t${j} = atomicLoad(&seen[lane * 16u + ${j}u]);`)}
        ${[
          [8, '0x00ff00ffu'],
          [4, '0x0f0f0f0fu'],
          [2, '0x33333333u'],
          [1, '0x55555555u'],
        ]
          .map(([j, mask]) => flip(j, mask, 16))
          .join('\n')}
        ${each(16, (j) => `atomicStore(&seen[lane * 16u + ${j}u], t${j});`)} }
      if (width > ${Math.log2(BINS)}u) {
        // Too far apart to put in order: their bits on their side.
        var g: array<u32, 32>;
        for (var j = 0u; j < 32u; j++) { g[j] = list[lane * 32u + j]; }
        var mask = 0x0000ffffu;
        for (var j = 16u; j > 0u; j >>= 1u) {
          for (var i = 0u; i < 32u; i = ((i | j) + 1u) & ~j) { let t = ((g[i] >> j) ^ g[i | j]) & mask; g[i | j] ^= t; g[i] ^= t << j; }
          mask ^= mask << (j >> 1u);
        }
        for (var j = 0u; j < 32u; j++) { list[lane * 32u + j] = g[j]; }
      }
    }
    workgroupBarrier();`,
    )}
    ${upto(
      7,
      `let packed = atomicLoad(&core[here.x >> 1u]);
    var passed = atomicLoad(&core[4]) - ((packed >> ((here.x & 1u) * 16u)) & 0xffffu);
    for (var i = here.y; i < here.y + 7u; i++) {
      let row = ends[i];
      passed += row.x - ((row.y >> (here.x * 4u)) & 15u);
    }
    var place = p.goal - passed;
    var found = 0u;
    if (width <= ${Math.log2(BINS)}u) {
      var mine = 0u; var w = 0u;
      for (; w < ${NW}u; w++) {
        mine = atomicLoad(&seen[w * 16u + here.x]) & atomicLoad(&seen[w * 16u + 8u + here.y]);
        let n = countOneBits(mine);
        if (place < n) { break; }
        place -= n;
      }
      found = list[w * 32u + place_of(mine, place)];
    } else {
      for (var w = 0u; w < ${NW}u; w++) { alive[w] = atomicLoad(&seen[w * 16u + here.x]) & atomicLoad(&seen[w * 16u + 8u + here.y]); }
      for (var b = width; b > 0u; b--) {
        var n = 0u;
        for (var w = 0u; w < ${NW}u; w++) { n += countOneBits(alive[w] & ~list[w * 32u + b - 1u]); }
        let one = place >= n;
        place -= select(0u, n, one);
        found = (found << 1u) | select(0u, 1u, one);
        let turn = select(0xffffffffu, 0u, one);
        for (var w = 0u; w < ${NW}u; w++) { alive[w] &= list[w * 32u + b - 1u] ^ turn; }
      }
    }
    made[c] = f32(p.low + bitcast<i32>(key.x + found)) / 4080.0;
    workgroupBarrier();
    for (var i = lane; i < ${NW * 16}u; i += 64u) { atomicStore(&seen[i], 0u); }`,
    )}
    ${stop < 7 ? 'made[c] = f32(key.x + key.y + under[lane]);' : ''}
    ${upto(2, `for (var i = lane; i < ${BINS}u; i += 64u) { atomicStore(&bin[i], 0u); }`)}
    if (lane < 5u) { atomicStore(&core[lane], 0u); }
  }
  let at = vec2i(x0 + i32(here.x), y0 + i32(here.y));
  if (at.x >= p.width || at.y >= p.rows) { return; }
  let pixel = at + vec2i(0, p.top);
  made.a = textureLoad(input, pixel, 0).a;
  textureStore(output, pixel, made);
}`;
  };
  // The unsorted list kept in a storage buffer, so a group holds little of
  // its own and more of them run at once.
  const kept = (r, B, how) => {
    const side = 2 * r + 1;
    const L = 2 * r + S;
    const spare = L * L - side * side;
    const NW = Math.ceil((spare + 1) / 32);
    const A = Math.ceil((L + 31) / 32);
    const m = Math.ceil((L * A) / 64);
    const R = Math.ceil(B / 2);
    const stop = how.stop ?? 99;
    const upto = (k, text) => (k <= stop ? text : '');
    const STAGES = [
      [16, '0x0000ffffu'],
      [8, '0x00ff00ffu'],
      [4, '0x0f0f0f0fu'],
      [2, '0x33333333u'],
      [1, '0x55555555u'],
    ];
    return `
${PARAMS}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> bits: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var<storage, read_write> list: array<u32>;
@group(0) @binding(5) var<uniform> from_tile: vec4u;
var<workgroup> total: array<atomic<u32>, ${3 * R * 4}>;
var<workgroup> ties: array<atomic<u32>, 9>;
var<workgroup> under: array<u32, ${L * A}>;
var<workgroup> core: array<atomic<u32>, 5>;
var<workgroup> ends: array<vec2u, 14>;
fn place_of(mask: u32, n: u32) -> u32 {
  var at = 0u; var left = n;
  for (var half = 16u; half > 0u; half >>= 1u) {
    let c = countOneBits((mask >> at) & ((1u << half) - 1u));
    if (left >= c) { left -= c; at += half; }
  }
  return at;
}
fn first_of(mask: u32, n: i32) -> u32 {
  if (n <= 0) { return 0u; }
  if (n >= i32(countOneBits(mask))) { return mask; }
  return mask & ((1u << place_of(mask, u32(n))) - 1u);
}
fn below_bits(n: i32) -> u32 { if (n <= 0) { return 0u; } if (n >= 32) { return 0xffffffffu; } return (1u << u32(n)) - 1u; }
fn key_at(x: i32, y: i32, c: u32) -> u32 {
  let v = i32(round(clamp(textureLoad(input, clamp(vec2i(x, y), vec2i(0), vec2i(p.width - 1, p.height - 1)), 0)[c] * 4080.0, -2e9, 2e9)));
  return select(min(bitcast<u32>(v) - bitcast<u32>(p.low), ${2 ** B - 1}u), 0u, v < p.low);
}
fn seen_by(at: i32) -> u32 {
  return (0xffu >> u32(max(0, 7 - at))) & (0xffu << u32(max(0, at - ${2 * r})));
}
@compute @workgroup_size(8, 8)
fn main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) here: vec3u, @builtin(local_invocation_index) lane: u32) {
  let across = (u32(p.width) + 7u) / 8u;
  let index = from_tile.x + group.x;
  let tile = vec2u(index % across, index / across);
  if (tile.y * 8u >= u32(p.rows)) { return; }
  let slab = group.x * ${NW * 32}u;
  let x0 = i32(tile.x) * 8; let y0 = i32(tile.y) * 8;
  let left = x0 - ${r} + p.pad;
  let off = left & 31;
  let first = u32(left >> 5u);
  let own = lane * ${m}u;
  ${each(
    m,
    (
      k,
    ) => `let at${k} = own + ${k}u; let row${k} = at${k} / ${A}u; let w${k} = at${k} % ${A}u;
  let mask${k} = select(0u, below_bits(off + ${L} - i32(w${k}) * 32) & ~below_bits(off - i32(w${k}) * 32), at${k} < ${L * A}u);
  let home${k} = ((min(u32(y0) + row${k}, u32(p.rows) + ${2 * r + 7}u) * p.words + first + w${k}) * 3u) * ${B}u;`,
  )}
  var made = vec4f(0.0);
  for (var c = 0u; c < 3u; c++) {
    var rank = vec2u(p.goal, p.goal + ${spare}u);
    var key = vec2u(0u);
    ${each(m, (k) => `var is${k} = vec2u(mask${k}); var lt${k} = vec2u(0u);`)}
    for (var round = 0u; round < ${R}u; round++) {
      let b = ${2 * R - 2}u - 2u * round;
      var few = vec2u(0u); var more = vec2u(0u); var half = vec2u(0u);
      ${each(
        m,
        (
          k,
        ) => `let p${k} = ${B % 2 ? `select(bits[home${k} + c * ${B}u + b + 1u], 0u, round == 0u)` : `bits[home${k} + c * ${B}u + b + 1u]`};
      let q${k} = bits[home${k} + c * ${B}u + b];
      let l${k} = is${k} & vec2u(~p${k}); let h${k} = is${k} & vec2u(p${k});
      few += countOneBits(l${k} & vec2u(~q${k})); half += countOneBits(l${k}); more += countOneBits(h${k} & vec2u(~q${k}));`,
      )}
      let slot = (c * ${R}u + round) * 4u;
      atomicAdd(&total[slot], few.x | (half.x << 16u));
      atomicAdd(&total[slot + 1u], few.y | (half.y << 16u));
      atomicAdd(&total[slot + 2u], more.x | (more.y << 16u));
      workgroupBarrier();
      let one = vec2u(atomicLoad(&total[slot]), atomicLoad(&total[slot + 1u]));
      let two = atomicLoad(&total[slot + 2u]);
      let halves = one >> vec2u(16u);
      let high = rank >= halves;
      rank -= select(vec2u(0u), halves, high);
      let next = select(one & vec2u(0xffffu), vec2u(two & 0xffffu, two >> 16u), high);
      let odd = rank >= next;
      rank -= select(vec2u(0u), next, odd);
      key = (key << vec2u(2u)) | select(vec2u(0u), vec2u(2u), high) | select(vec2u(0u), vec2u(1u), odd);
      let hs = select(vec2u(0u), vec2u(0xffffffffu), high);
      let os = select(vec2u(0u), vec2u(0xffffffffu), odd);
      ${each(m, (k) => `{ let part = select(l${k}, h${k}, high); lt${k} |= (l${k} & hs) | (part & vec2u(~q${k}) & os); is${k} = part & (vec2u(q${k}) ^ ~os); }`)}
    }
    let bound = vec2i(rank) + vec2i(0, 1);
    let width = 32u - countLeadingZeros(key.y - key.x);
    ${each(
      m,
      (
        k,
      ) => `let even${k} = vec2i(vec2u(atomicAdd(&ties[c * 3u], countOneBits(is${k}.x)), atomicAdd(&ties[c * 3u + 1u], countOneBits(is${k}.y))));
    let under${k} = lt${k}.x | first_of(is${k}.x, bound.x - even${k}.x);
    let on${k} = (lt${k}.y | first_of(is${k}.y, bound.y - even${k}.y)) & ~under${k};
    if (at${k} < ${L * A}u) { under[at${k}] = under${k}; }`,
    )}
    ${upto(
      2,
      `var q = slab + atomicAdd(&ties[c * 3u + 2u], ${each(m, (k) => `countOneBits(on${k})`, ' + ')});
    ${each(
      m,
      (
        k,
      ) => `{ var left_on = on${k}; let by_row = seen_by(i32(row${k})) << 24u; let y = p.top + y0 - ${r} + i32(row${k});
      while (left_on != 0u) { let t = firstTrailingBit(left_on); left_on &= left_on - 1u;
      let column = i32(w${k} * 32u + t) - off;
      list[q] = (key_at(x0 - ${r} + column, y, c) - key.x) | (seen_by(column) << 16u) | by_row; q++; } }`,
    )}`,
    )}
    storageBarrier();
    workgroupBarrier();
    ${upto(
      3,
      `for (var row = lane; row < ${L}u; row += 64u) {
      ${each(A, (w) => `let u${w} = under[row * ${A}u + ${w}u];`, ' ')}
      let all = ${each(A, (w) => `countOneBits(u${w})`, ' + ')};
      let words = array<u32, ${A + 1}>(${each(A, (w) => `u${w}`, ', ')}, 0u);
      let l = u32(off); let e = u32(off + ${side});
      let lefts = ((words[l >> 5u] >> (l & 31u)) | ((words[(l >> 5u) + 1u] << 1u) << (31u - (l & 31u)))) & 127u;
      let rights = ((words[e >> 5u] >> (e & 31u)) | ((words[min((e >> 5u) + 1u, ${A}u)] << 1u) << (31u - (e & 31u)))) & 127u;
      var out = 0u;
      for (var i = 0u; i < 8u; i++) { out |= (countOneBits(lefts & ((1u << i) - 1u)) + countOneBits(rights >> i)) << (i * 4u); }
      if (row < 7u) { ends[row] = vec2u(all, out); }
      else if (row > ${2 * r}u) { ends[row - ${2 * r + 1 - 7}u] = vec2u(all, out); }
      else {
        atomicAdd(&core[4], all);
        for (var i = 0u; i < 4u; i++) { atomicAdd(&core[i], ((out >> (i * 8u)) & 15u) | (((out >> (i * 8u + 4u)) & 15u) << 16u)); }
      }
    }`,
    )}
    ${upto(
      4,
      `if (lane < ${NW}u) {
      let from_ = slab + lane * 32u;
      ${each(32, (j) => `var t${j} = ${`list[from_ + ${j}u]`};`)}
      ${
        (spare + 1) % 32
          ? `if (lane == ${NW - 1}u) { ${range(32)
              .filter((j) => j >= (spare + 1) % 32)
              .map((j) => `t${j} = 0u;`)
              .join(' ')} }`
          : ''
      }
      ${STAGES.map(([j, mask]) =>
        range(32)
          .filter((i) => !(i & j))
          .map(
            (i) =>
              `{ let t = ((t${i} >> ${j}u) ^ t${i + j}) & ${mask}; t${i + j} ^= t; t${i} ^= t << ${j}u; }`,
          )
          .join('\n'),
      ).join('\n')}
      ${each(32, (j) => `list[from_ + ${j}u] = t${j};`)}
    }
    storageBarrier();
    workgroupBarrier();`,
    )}
    ${upto(
      5,
      `let packed = atomicLoad(&core[here.x >> 1u]);
    var passed = atomicLoad(&core[4]) - ((packed >> ((here.x & 1u) * 16u)) & 0xffffu);
    for (var i = here.y; i < here.y + 7u; i++) {
      let row = ends[i];
      passed += row.x - ((row.y >> (here.x * 4u)) & 15u);
    }
    var place = p.goal - passed;
    ${each(NW, (w) => `var a${w} = list[slab + ${w * 32 + 16}u + here.x] & list[slab + ${w * 32 + 24}u + here.y];`)}
    var found = 0u;
    for (var b = width; b > 0u; b--) {
      let at = slab + b - 1u;
      ${
        how.twice
          ? `let n = ${each(NW, (w) => `countOneBits(a${w} & ~list[at + ${w * 32}u])`, ' + ')};`
          : `${each(NW, (w) => `let v${w} = ~list[at + ${w * 32}u];`)}
      let n = ${each(NW, (w) => `countOneBits(a${w} & v${w})`, ' + ')};`
      }
      let one = place >= n;
      place -= select(0u, n, one);
      found = (found << 1u) | select(0u, 1u, one);
      let turn = select(${how.twice ? '0xffffffffu, 0u' : '0u, 0xffffffffu'}, one);
      ${each(NW, (w) => (how.twice ? `a${w} &= list[at + ${w * 32}u] ^ turn;` : `a${w} &= v${w} ^ turn;`))}
    }
    made[c] = f32(p.low + bitcast<i32>(key.x + found)) / 4080.0;
    storageBarrier();
    workgroupBarrier();`,
    )}
    ${stop < 5 ? 'made[c] = f32(key.x + key.y + under[lane]);' : ''}
    if (lane < 5u) { atomicStore(&core[lane], 0u); }
  }
  let at = vec2i(x0 + i32(here.x), y0 + i32(here.y));
  if (at.x >= p.width || at.y >= p.rows) { return; }
  let pixel = at + vec2i(0, p.top);
  made.a = textureLoad(input, pixel, 0).a;
  textureStore(output, pixel, made);
}`;
  };
  // Each lane gathers 32 of the listed values, no more and no fewer, turns
  // them on their side in its registers and keeps only that. Tiles
  // SX × 8 pixels.
  const even = (r, B, how) => {
    const SX = how.wide ?? 8;
    const LANES = SX * 8;
    const side = 2 * r + 1;
    const LX = 2 * r + SX;
    const LY = 2 * r + 8;
    const spare = LX * LY - side * side;
    const NW = Math.ceil((spare + 1) / 32);
    const A = Math.ceil((LX + 31) / 32);
    const m = Math.ceil((LY * A) / LANES);
    const R = Math.ceil(B / 2);
    const stop = how.stop ?? 99;
    const upto = (k, text) => (k <= stop ? text : '');
    // A word's planes: the key's 16, then who has it in sight by column, by row.
    const WORDS = 16 + SX + 8;
    const flips = (count, stages, name) =>
      stages
        .map(([j, mask]) =>
          range(count)
            .filter((i) => !(i & j))
            .map(
              (i) =>
                `{ let t = ((${name}${i} >> ${j}u) ^ ${name}${i + j}) & ${mask}; ${name}${i + j} ^= t; ${name}${i} ^= t << ${j}u; }`,
            )
            .join('\n'),
        )
        .join('\n');
    const HALVES = [
      [8, '0x00ff00ffu'],
      [4, '0x0f0f0f0fu'],
      [2, '0x33333333u'],
      [1, '0x55555555u'],
    ];
    return `
${PARAMS}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> bits: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var<storage, read_write> list: array<u32>;
@group(0) @binding(5) var<uniform> from_tile: vec4u;
var<workgroup> total: array<atomic<u32>, ${3 * R * 4}>;
var<workgroup> ties: array<atomic<u32>, 6>;
var<workgroup> under: array<u32, ${LY * A}>;
var<workgroup> on: array<u32, ${LY * A}>;
var<workgroup> block: array<u32, ${LANES}>;
var<workgroup> core: array<atomic<u32>, ${SX + 1}>;
var<workgroup> ends: array<array<u32, ${SX / 8 + 1}>, 14>;
fn place_of(mask: u32, n: u32) -> u32 {
  var at = 0u; var left = n;
  for (var half = 16u; half > 0u; half >>= 1u) {
    let c = countOneBits((mask >> at) & ((1u << half) - 1u));
    if (left >= c) { left -= c; at += half; }
  }
  return at;
}
fn first_of(mask: u32, n: i32) -> u32 {
  if (n <= 0) { return 0u; }
  if (n >= i32(countOneBits(mask))) { return mask; }
  return mask & ((1u << place_of(mask, u32(n))) - 1u);
}
fn below_bits(n: i32) -> u32 { if (n <= 0) { return 0u; } if (n >= 32) { return 0xffffffffu; } return (1u << u32(n)) - 1u; }
fn key_at(x: i32, y: i32, c: u32) -> u32 {
  let v = i32(round(clamp(textureLoad(input, clamp(vec2i(x, y), vec2i(0), vec2i(p.width - 1, p.height - 1)), 0)[c] * 4080.0, -2e9, 2e9)));
  return select(min(bitcast<u32>(v) - bitcast<u32>(p.low), ${2 ** B - 1}u), 0u, v < p.low);
}
fn seen_by(at: i32, count: i32) -> u32 {
  return (((1u << u32(count)) - 1u) >> u32(max(0, count - 1 - at))) & (((1u << u32(count)) - 1u) << u32(max(0, at - ${2 * r})));
}
@compute @workgroup_size(${SX}, 8)
fn main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) here: vec3u, @builtin(local_invocation_index) lane: u32) {
  let across = (u32(p.width) + ${SX - 1}u) / ${SX}u;
  let index = from_tile.x + group.x;
  let tile = vec2u(index % across, index / across);
  if (tile.y * 8u >= u32(p.rows)) { return; }
  let slab = group.x * ${NW * WORDS}u;
  let x0 = i32(tile.x) * ${SX}; let y0 = i32(tile.y) * 8;
  let left = x0 - ${r} + p.pad;
  let off = left & 31;
  let first = u32(left >> 5u);
  let own = lane * ${m}u;
  ${each(
    m,
    (
      k,
    ) => `let at${k} = own + ${k}u; let row${k} = at${k} / ${A}u; let w${k} = at${k} % ${A}u;
  let mask${k} = select(0u, below_bits(off + ${LX} - i32(w${k}) * 32) & ~below_bits(off - i32(w${k}) * 32), at${k} < ${LY * A}u);
  let home${k} = ((min(u32(y0) + row${k}, u32(p.rows) + ${2 * r + 7}u) * p.words + first + w${k}) * 3u) * ${B}u;`,
  )}
  var made = vec4f(0.0);
  for (var c = 0u; c < 3u; c++) {
    var rank = vec2u(p.goal, p.goal + ${spare}u);
    var key = vec2u(0u);
    ${each(m, (k) => `var is${k} = vec2u(mask${k}); var lt${k} = vec2u(0u);`)}
    for (var round = 0u; round < ${R}u; round++) {
      let b = ${2 * R - 2}u - 2u * round;
      var few = vec2u(0u); var more = vec2u(0u); var half = vec2u(0u);
      ${each(
        m,
        (
          k,
        ) => `let p${k} = ${B % 2 ? `select(bits[home${k} + c * ${B}u + b + 1u], 0u, round == 0u)` : `bits[home${k} + c * ${B}u + b + 1u]`};
      let q${k} = bits[home${k} + c * ${B}u + b];
      let l${k} = is${k} & vec2u(~p${k}); let h${k} = is${k} & vec2u(p${k});
      few += countOneBits(l${k} & vec2u(~q${k})); half += countOneBits(l${k}); more += countOneBits(h${k} & vec2u(~q${k}));`,
      )}
      let slot = (c * ${R}u + round) * 4u;
      atomicAdd(&total[slot], few.x | (half.x << 16u));
      atomicAdd(&total[slot + 1u], few.y | (half.y << 16u));
      atomicAdd(&total[slot + 2u], more.x | (more.y << 16u));
      workgroupBarrier();
      let one = vec2u(atomicLoad(&total[slot]), atomicLoad(&total[slot + 1u]));
      let two = atomicLoad(&total[slot + 2u]);
      let halves = one >> vec2u(16u);
      let high = rank >= halves;
      rank -= select(vec2u(0u), halves, high);
      let next = select(one & vec2u(0xffffu), vec2u(two & 0xffffu, two >> 16u), high);
      let odd = rank >= next;
      rank -= select(vec2u(0u), next, odd);
      key = (key << vec2u(2u)) | select(vec2u(0u), vec2u(2u), high) | select(vec2u(0u), vec2u(1u), odd);
      let hs = select(vec2u(0u), vec2u(0xffffffffu), high);
      let os = select(vec2u(0u), vec2u(0xffffffffu), odd);
      ${each(m, (k) => `{ let part = select(l${k}, h${k}, high); lt${k} |= (l${k} & hs) | (part & vec2u(~q${k}) & os); is${k} = part & (vec2u(q${k}) ^ ~os); }`)}
    }
    let bound = vec2i(rank) + vec2i(0, 1);
    let width = 32u - countLeadingZeros(key.y - key.x);
    var mine = 0u;
    ${each(
      m,
      (
        k,
      ) => `let even${k} = vec2i(vec2u(atomicAdd(&ties[c * 2u], countOneBits(is${k}.x)), atomicAdd(&ties[c * 2u + 1u], countOneBits(is${k}.y))));
    let under${k} = lt${k}.x | first_of(is${k}.x, bound.x - even${k}.x);
    let on${k} = (lt${k}.y | first_of(is${k}.y, bound.y - even${k}.y)) & ~under${k};
    mine += countOneBits(on${k});
    if (at${k} < ${LY * A}u) { under[at${k}] = under${k}; on[at${k}] = on${k}; }`,
    )}
    block[lane] = mine;
    workgroupBarrier();
    ${upto(
      2,
      `if (lane < ${NW}u) {
      // From the lane whose words hold this one's first value on.
      var skip = lane * 32u;
      var l = 0u;
      while (l < ${LANES - 1}u && skip >= block[l]) { skip -= block[l]; l++; }
      var at = l * ${m}u;
      var cur = on[at];
      loop { let n = countOneBits(cur); if (skip < n) { break; } skip -= n; at++; if (at >= ${LY * A}u) { cur = 0u; break; } cur = on[at]; }
      cur &= ~((1u << place_of(cur, skip)) - 1u);
      ${SX === 8 ? 'var t = array<u32, 32>();' : 'var t = array<u32, 32>(); var s = array<u32, 32>();'}
      for (var j = 0u; j < 32u;) {
        if (cur == 0u) { at++; if (at >= ${LY * A}u) { break; } cur = on[at]; continue; }
        let column = i32((at % ${A}u) * 32u + firstTrailingBit(cur)) - off;
        cur &= cur - 1u;
        let row = i32(at / ${A}u);
        let v = key_at(x0 - ${r} + column, p.top + y0 - ${r} + row, c) - key.x;
        ${SX === 8 ? 't[j] = v | (seen_by(column, 8) << 16u) | (seen_by(row, 8) << 24u);' : 't[j] = v | (seen_by(row, 8) << 16u); s[j] = seen_by(column, 16);'}
        j++;
      }
      ${each(32, (j) => `var t${j} = t[${j}];`, ' ')}
      ${flips(32, [[16, '0x0000ffffu'], ...HALVES], 't')}
      let to = slab + lane * ${WORDS}u;
      ${
        SX === 8
          ? each(32, (j) => `list[to + ${j}u] = t${j};`, ' ')
          : `${each(16, (j) => `list[to + ${j}u] = t${j};`, ' ')} ${each(8, (j) => `list[to + ${32 + j}u] = t${16 + j};`, ' ')}
      ${each(16, (j) => `var s${j} = s[${j}] | (s[${j + 16}] << 16u);`, ' ')}
      ${flips(16, HALVES, 's')}
      ${each(16, (j) => `list[to + ${16 + j}u] = s${j};`, ' ')}`
      }
    }`,
    )}
    ${upto(
      3,
      `for (var row = lane; row < ${LY}u; row += ${LANES}u) {
      ${each(A, (w) => `let u${w} = under[row * ${A}u + ${w}u];`, ' ')}
      let all = ${each(A, (w) => `countOneBits(u${w})`, ' + ')};
      let words = array<u32, ${A + 2}>(${each(A, (w) => `u${w}`, ', ')}, 0u, 0u);
      let l = u32(off); let e = u32(off + ${side});
      let lefts = ((words[l >> 5u] >> (l & 31u)) | ((words[(l >> 5u) + 1u] << 1u) << (31u - (l & 31u)))) & ${2 ** (SX - 1) - 1}u;
      let rights = ((words[e >> 5u] >> (e & 31u)) | ((words[(e >> 5u) + 1u] << 1u) << (31u - (e & 31u)))) & ${2 ** (SX - 1) - 1}u;
      var out = array<u32, ${SX / 8}>();
      for (var i = 0u; i < ${SX}u; i++) { out[i >> 3u] |= (countOneBits(lefts & ((1u << i) - 1u)) + countOneBits(rights >> i)) << ((i & 7u) * 4u); }
      if (row < 7u || row > ${2 * r}u) {
        let to = select(row, row - ${2 * r + 1 - 7}u, row > 6u);
        ${each(SX / 8, (h) => `ends[to][${h}] = out[${h}];`, ' ')} ends[to][${SX / 8}] = all;
      } else {
        atomicAdd(&core[${SX}], all);
        for (var i = 0u; i < ${SX}u; i++) { atomicAdd(&core[i], (out[i >> 3u] >> ((i & 7u) * 4u)) & 15u); }
      }
    }`,
    )}
    storageBarrier();
    workgroupBarrier();
    ${upto(
      5,
      `var passed = atomicLoad(&core[${SX}]) - atomicLoad(&core[here.x]);
    for (var i = here.y; i < here.y + 7u; i++) { passed += ends[i][${SX / 8}] - ((ends[i][here.x >> 3u] >> ((here.x & 7u) * 4u)) & 15u); }
    var place = p.goal - passed;
    ${each(NW, (w) => `var a${w} = list[slab + ${w * WORDS + 16}u + here.x] & list[slab + ${w * WORDS + 16 + SX}u + here.y];`)}
    var found = 0u;
    for (var b = width; b > 0u; b--) {
      let at = slab + b - 1u;
      let n = ${each(NW, (w) => `countOneBits(a${w} & ~list[at + ${w * WORDS}u])`, ' + ')};
      let one = place >= n;
      place -= select(0u, n, one);
      found = (found << 1u) | select(0u, 1u, one);
      let turn = select(0xffffffffu, 0u, one);
      ${each(NW, (w) => `a${w} &= list[at + ${w * WORDS}u] ^ turn;`)}
    }
    made[c] = f32(p.low + bitcast<i32>(key.x + found)) / 4080.0;
    storageBarrier();
    workgroupBarrier();`,
    )}
    ${stop < 5 ? 'made[c] = f32(key.x + key.y + under[lane]);' : ''}
    if (lane < ${SX + 1}u) { atomicStore(&core[lane], 0u); }
  }
  let at = vec2i(x0 + i32(here.x), y0 + i32(here.y));
  if (at.x >= p.width || at.y >= p.rows) { return; }
  let pixel = at + vec2i(0, p.top);
  made.a = textureLoad(input, pixel, 0).a;
  textureStore(output, pixel, made);
}`;
  };
  // Three passes: only the tile's search needs its lanes to wait for each
  // other. Gathering a word's 32 values and a pixel's own search are threads
  // on their own, as many at once as the GPU has room for.
  const passes = (r, B, how) => {
    const side = 2 * r + 1;
    const L = 2 * r + 8;
    const spare = L * L - side * side;
    const NW = Math.ceil((spare + 1) / 32);
    const A = Math.ceil((L + 31) / 32);
    const m = Math.ceil((L * A) / 64);
    const R = Math.ceil(B / 2);
    // Of each tile's channel: its first key and bits, its rows' counts before them, the words listed, each pixel's count passed.
    const ROWS_AT = 2;
    const ON_AT = ROWS_AT + L + 1;
    const PASSED_AT = ON_AT + L * A;
    const HEAD = PASSED_AT + 64;
    const flips = [
      [16, '0x0000ffffu'],
      [8, '0x00ff00ffu'],
      [4, '0x0f0f0f0fu'],
      [2, '0x33333333u'],
      [1, '0x55555555u'],
    ]
      .map(([j, mask]) =>
        range(32)
          .filter((i) => !(i & j))
          .map(
            (i) =>
              `{ let t = ((t${i} >> ${j}u) ^ t${i + j}) & ${mask}; t${i + j} ^= t; t${i} ^= t << ${j}u; }`,
          )
          .join('\n'),
      )
      .join('\n');
    const common = `
${PARAMS}
fn place_of(mask: u32, n: u32) -> u32 {
  var at = 0u; var left = n;
  for (var half = 16u; half > 0u; half >>= 1u) {
    let c = countOneBits((mask >> at) & ((1u << half) - 1u));
    if (left >= c) { left -= c; at += half; }
  }
  return at;
}
fn below_bits(n: i32) -> u32 { if (n <= 0) { return 0u; } if (n >= 32) { return 0xffffffffu; } return (1u << u32(n)) - 1u; }
`;
    const search = `${common}
@group(0) @binding(1) var<storage, read> bits: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(4) var<storage, read_write> head: array<u32>;
@group(0) @binding(5) var<uniform> from_tile: vec4u;
var<workgroup> total: array<atomic<u32>, ${3 * R * 4}>;
var<workgroup> ties: array<atomic<u32>, 6>;
var<workgroup> under: array<u32, ${L * A}>;
var<workgroup> in_row: array<atomic<u32>, ${3 * L}>;
var<workgroup> core: array<atomic<u32>, 15>;
var<workgroup> ends: array<vec2u, 14>;
fn first_of(mask: u32, n: i32) -> u32 {
  if (n <= 0) { return 0u; }
  if (n >= i32(countOneBits(mask))) { return mask; }
  return mask & ((1u << place_of(mask, u32(n))) - 1u);
}
@compute @workgroup_size(8, 8)
fn main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) here: vec3u, @builtin(local_invocation_index) lane: u32) {
  let across = (u32(p.width) + 7u) / 8u;
  let index = from_tile.x + group.x;
  let tile = vec2u(index % across, index / across);
  if (tile.y * 8u >= u32(p.rows)) { return; }
  let left = i32(tile.x) * 8 - ${r} + p.pad;
  let off = left & 31;
  let first = u32(left >> 5u);
  let own = lane * ${m}u;
  ${each(
    m,
    (
      k,
    ) => `let at${k} = own + ${k}u; let row${k} = at${k} / ${A}u; let w${k} = at${k} % ${A}u;
  let mask${k} = select(0u, below_bits(off + ${L} - i32(w${k}) * 32) & ~below_bits(off - i32(w${k}) * 32), at${k} < ${L * A}u);
  let home${k} = ((min(tile.y * 8u + row${k}, u32(p.rows) + ${2 * r + 7}u) * p.words + first + w${k}) * 3u) * ${B}u;`,
  )}
  for (var c = 0u; c < 3u; c++) {
    let to = (group.x * 3u + c) * ${HEAD}u;
    var rank = vec2u(p.goal, p.goal + ${spare}u);
    var key = vec2u(0u);
    ${each(m, (k) => `var is${k} = vec2u(mask${k}); var lt${k} = vec2u(0u);`)}
    for (var round = 0u; round < ${R}u; round++) {
      let b = ${2 * R - 2}u - 2u * round;
      var few = vec2u(0u); var more = vec2u(0u); var half = vec2u(0u);
      ${each(
        m,
        (
          k,
        ) => `let p${k} = ${B % 2 ? `select(bits[home${k} + c * ${B}u + b + 1u], 0u, round == 0u)` : `bits[home${k} + c * ${B}u + b + 1u]`};
      let q${k} = bits[home${k} + c * ${B}u + b];
      let l${k} = is${k} & vec2u(~p${k}); let h${k} = is${k} & vec2u(p${k});
      few += countOneBits(l${k} & vec2u(~q${k})); half += countOneBits(l${k}); more += countOneBits(h${k} & vec2u(~q${k}));`,
      )}
      let slot = (c * ${R}u + round) * 4u;
      atomicAdd(&total[slot], few.x | (half.x << 16u));
      atomicAdd(&total[slot + 1u], few.y | (half.y << 16u));
      atomicAdd(&total[slot + 2u], more.x | (more.y << 16u));
      workgroupBarrier();
      let one = vec2u(atomicLoad(&total[slot]), atomicLoad(&total[slot + 1u]));
      let two = atomicLoad(&total[slot + 2u]);
      let halves = one >> vec2u(16u);
      let high = rank >= halves;
      rank -= select(vec2u(0u), halves, high);
      let next = select(one & vec2u(0xffffu), vec2u(two & 0xffffu, two >> 16u), high);
      let odd = rank >= next;
      rank -= select(vec2u(0u), next, odd);
      key = (key << vec2u(2u)) | select(vec2u(0u), vec2u(2u), high) | select(vec2u(0u), vec2u(1u), odd);
      let hs = select(vec2u(0u), vec2u(0xffffffffu), high);
      let os = select(vec2u(0u), vec2u(0xffffffffu), odd);
      ${each(m, (k) => `{ let part = select(l${k}, h${k}, high); lt${k} |= (l${k} & hs) | (part & vec2u(~q${k}) & os); is${k} = part & (vec2u(q${k}) ^ ~os); }`)}
    }
    let bound = vec2i(rank) + vec2i(0, 1);
    if (lane == 0u) { head[to] = key.x; head[to + 1u] = 32u - countLeadingZeros(key.y - key.x); }
    ${each(
      m,
      (
        k,
      ) => `let even${k} = vec2i(vec2u(atomicAdd(&ties[c * 2u], countOneBits(is${k}.x)), atomicAdd(&ties[c * 2u + 1u], countOneBits(is${k}.y))));
    let under${k} = lt${k}.x | first_of(is${k}.x, bound.x - even${k}.x);
    let on${k} = (lt${k}.y | first_of(is${k}.y, bound.y - even${k}.y)) & ~under${k};
    if (at${k} < ${L * A}u) { under[at${k}] = under${k}; head[to + ${ON_AT}u + at${k}] = on${k}; atomicAdd(&in_row[c * ${L}u + row${k}], countOneBits(on${k})); }`,
    )}
    workgroupBarrier();
    var before = 0u;
    var seen = 0u;
    for (var row = lane; row < ${L + 1}u; row += 64u) {
      for (; seen < row; seen++) { before += atomicLoad(&in_row[c * ${L}u + seen]); }
      head[to + ${ROWS_AT}u + row] = before;
      if (row == ${L}u) { break; }
      ${each(A, (w) => `let u${w} = under[row * ${A}u + ${w}u];`, ' ')}
      let all = ${each(A, (w) => `countOneBits(u${w})`, ' + ')};
      let words = array<u32, ${A + 1}>(${each(A, (w) => `u${w}`, ', ')}, 0u);
      let l = u32(off); let e = u32(off + ${side});
      let lefts = ((words[l >> 5u] >> (l & 31u)) | ((words[(l >> 5u) + 1u] << 1u) << (31u - (l & 31u)))) & 127u;
      let rights = ((words[e >> 5u] >> (e & 31u)) | ((words[min((e >> 5u) + 1u, ${A}u)] << 1u) << (31u - (e & 31u)))) & 127u;
      var out = 0u;
      for (var i = 0u; i < 8u; i++) { out |= (countOneBits(lefts & ((1u << i) - 1u)) + countOneBits(rights >> i)) << (i * 4u); }
      if (row < 7u) { ends[row] = vec2u(all, out); }
      else if (row > ${2 * r}u) { ends[row - ${2 * r + 1 - 7}u] = vec2u(all, out); }
      else {
        atomicAdd(&core[c * 5u + 4u], all);
        for (var i = 0u; i < 4u; i++) { atomicAdd(&core[c * 5u + i], ((out >> (i * 8u)) & 15u) | (((out >> (i * 8u + 4u)) & 15u) << 16u)); }
      }
    }
    workgroupBarrier();
    var passed = atomicLoad(&core[c * 5u + 4u]) - ((atomicLoad(&core[c * 5u + (here.x >> 1u)]) >> ((here.x & 1u) * 16u)) & 0xffffu);
    for (var i = here.y; i < here.y + 7u; i++) { passed += ends[i].x - ((ends[i].y >> (here.x * 4u)) & 15u); }
    head[to + ${PASSED_AT}u + lane] = passed;
    workgroupBarrier();
  }
}`;
    const gather = `${common}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(4) var<storage, read> head: array<u32>;
@group(0) @binding(5) var<uniform> from_tile: vec4u;
@group(0) @binding(6) var<storage, read_write> list: array<u32>;
fn seen_by(at: i32) -> u32 {
  return (0xffu >> u32(max(0, 7 - at))) & (0xffu << u32(max(0, at - ${2 * r})));
}
fn key_at(x: i32, y: i32, c: u32) -> u32 {
  let v = i32(round(clamp(textureLoad(input, clamp(vec2i(x, y), vec2i(0), vec2i(p.width - 1, p.height - 1)), 0)[c] * 4080.0, -2e9, 2e9)));
  return select(min(bitcast<u32>(v) - bitcast<u32>(p.low), ${2 ** B - 1}u), 0u, v < p.low);
}
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let one = id.x + id.y * ${64 * 1024}u;
  if (one >= from_tile.y * ${3 * NW}u) { return; }
  let which = one / ${NW}u;
  let word = one % ${NW}u;
  let c = which % 3u;
  let across = (u32(p.width) + 7u) / 8u;
  let index = from_tile.x + which / 3u;
  let x0 = i32(index % across) * 8; let y0 = i32(index / across) * 8 + p.top;
  let off = (x0 - ${r} + p.pad) & 31;
  let of = which * ${HEAD}u;
  let low = head[of];
  // The row this word's first value is in, then its place there.
  var row = 0u;
  for (var leap = 64u; leap > 0u; leap >>= 1u) {
    if (row + leap < ${L}u && head[of + ${ROWS_AT}u + row + leap] <= word * 32u) { row += leap; }
  }
  var skip = word * 32u - head[of + ${ROWS_AT}u + row];
  var at = row * ${A}u;
  var cur = head[of + ${ON_AT}u + at];
  loop {
    let n = countOneBits(cur);
    if (skip < n) { cur &= ~((1u << place_of(cur, skip)) - 1u); break; }
    skip -= n; at++;
    if (at >= ${L * A}u) { cur = 0u; break; }
    cur = head[of + ${ON_AT}u + at];
  }
  // Where they are first, then all of them read at once.
  var places = array<u32, 32>();
  for (var j = 0u; j < 32u;) {
    if (cur == 0u) { at++; if (at >= ${L * A}u) { break; } cur = head[of + ${ON_AT}u + at]; continue; }
    places[j] = 0x80000000u | (at << 5u) | firstTrailingBit(cur);
    cur &= cur - 1u;
    j++;
  }
  ${each(
    32,
    (
      j,
    ) => `let s${j} = places[${j}]; let r${j} = i32((s${j} >> 5u) & 0xffffu) / ${A}; let c${j} = (i32((s${j} >> 5u) & 0xffffu) % ${A}) * 32 + i32(s${j} & 31u) - off;
  let k${j} = key_at(x0 - ${r} + c${j}, y0 - ${r} + r${j}, c);`,
  )}
  ${each(32, (j) => `var t${j} = select(0u, (k${j} - low) | (seen_by(c${j}) << 16u) | (seen_by(r${j}) << 24u), s${j} != 0u);`)}
  ${flips}
  let to = one * 32u;
  ${each(32, (j) => `list[to + ${j}u] = t${j};`)}
}`
      .replaceAll('let of =', 'let from_ =')
      .replaceAll('of + ', 'from_ + ')
      .replaceAll('head[of]', 'head[from_]');
    const pick = `${common}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(4) var<storage, read> head: array<u32>;
@group(0) @binding(5) var<uniform> from_tile: vec4u;
@group(0) @binding(6) var<storage, read> list: array<u32>;
@compute @workgroup_size(8, 8)
fn main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) here: vec3u, @builtin(local_invocation_index) lane: u32) {
  let across = (u32(p.width) + 7u) / 8u;
  let index = from_tile.x + group.x;
  let at_pixel = vec2i(vec2u(index % across, index / across) * 8u + here.xy);
  if (at_pixel.x >= p.width || at_pixel.y >= p.rows) { return; }
  let pixel = at_pixel + vec2i(0, p.top);
  var made = vec4f(0.0, 0.0, 0.0, textureLoad(input, pixel, 0).a);
  for (var c = 0u; c < 3u; c++) {
    let which = group.x * 3u + c;
    let slab = which * ${NW * 32}u;
    let low = head[which * ${HEAD}u];
    let width = head[which * ${HEAD}u + 1u];
    var place = p.goal - head[which * ${HEAD}u + ${PASSED_AT}u + lane];
    ${each(NW, (w) => `var a${w} = list[slab + ${w * 32 + 16}u + here.x] & list[slab + ${w * 32 + 24}u + here.y];`)}
    var found = 0u;
    for (var b = width; b > 0u; b--) {
      let at = slab + b - 1u;
      let n = ${each(NW, (w) => `countOneBits(a${w} & ~list[at + ${w * 32}u])`, ' + ')};
      let one = place >= n;
      place -= select(0u, n, one);
      found = (found << 1u) | select(0u, 1u, one);
      let turn = select(0xffffffffu, 0u, one);
      ${each(NW, (w) => `a${w} &= list[at + ${w * 32}u] ^ turn;`)}
    }
    made[c] = f32(p.low + bitcast<i32>(low + found)) / 4080.0;
  }
  textureStore(output, pixel, made);
}`;
    return { search, gather, pick, NW, HEAD };
  };
  const planeCode = (B) => `
${PARAMS}
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> bits: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(3) var<uniform> r: vec4i;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= p.words || i32(id.y) >= p.rows + 2 * r.x + 8) { return; }
  let y = clamp(p.top - r.x + i32(id.y), 0, p.height - 1);
  var out: array<vec3u, ${B}>;
  for (var i = 0; i < 32; i++) {
    let x = clamp(i32(id.x) * 32 + i - p.pad, 0, p.width - 1);
    let v = vec3i(round(clamp(textureLoad(input, vec2i(x, y), 0).rgb * 4080.0, vec3f(-2e9), vec3f(2e9))));
    let k = select(min(bitcast<vec3u>(v) - vec3u(bitcast<u32>(p.low)), vec3u(${B === 32 ? '0xffffffffu' : `${2 ** B - 1}u`})), vec3u(0u), v < vec3i(p.low));
    for (var b = 0; b < ${B}; b++) { out[b] |= ((k >> vec3u(u32(b))) & vec3u(1u)) << vec3u(u32(i)); }
  }
  let at = (id.y * p.words + id.x) * ${3 * B}u;
  for (var b = 0; b < ${B}; b++) { for (var c = 0; c < 3; c++) { bits[at + u32(c * ${B} + b)] = out[b][c]; } }
}`;
  const cache = new Map();
  const make = (d, text) => {
    let q = cache.get(text);
    if (!q) {
      q = d.createComputePipeline({
        layout: 'auto',
        compute: {
          module: d.createShaderModule({ code: text }),
          entryPoint: 'main',
        },
      });
      cache.set(text, q);
    }
    return q;
  };
  return async (d, pic, r, how = {}) => {
    const { newPicture } = api;
    const { width: W, height: H } = pic;
    const B = how.B ?? 13;
    const pad = 64,
      words = Math.ceil((W + 2 * pad) / 32) + 1;
    const rowBytes = words * 3 * B * 4;
    const band = Math.min(
      Math.ceil(H / 8) * 8,
      Math.max(
        8,
        Math.floor(((how.bytes ?? 96e6) / rowBytes - 2 * r - 8) / 8) * 8,
      ),
    );
    const buf = d.createBuffer({
      size: rowBytes * (band + 2 * r + 8),
      usage: 128,
    });
    const out = newPicture(d, W, H);
    const one = make(d, planeCode(B)),
      two = how.passes
        ? null
        : make(
            d,
            how.even
              ? even(r, B, how)
              : how.kept
                ? kept(r, B, how)
                : how.sorted
                  ? sorted(r, B, how)
                  : code(r, B),
          );
    const goal = ((2 * r + 1) ** 2 - 1) / 2;
    const ru = d.createBuffer({ size: 16, usage: 64 | 8 });
    d.queue.writeBuffer(ru, 0, new Int32Array([r, 0, 0, 0]));
    for (let top = 0; top < H; top += band) {
      const rows = Math.min(band, H - top);
      const u = d.createBuffer({ size: 32, usage: 64 | 8 });
      d.queue.writeBuffer(
        u,
        0,
        new Int32Array([W, H, top, rows, words, pad, how.low ?? -1024, goal]),
      );
      const e = d.createCommandEncoder();
      const pass = (pipeline, entries, x, y) => {
        const c = e.beginComputePass();
        c.setPipeline(pipeline);
        c.setBindGroup(
          0,
          d.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: entries.map((resource, binding) => ({
              binding,
              resource,
            })),
          }),
        );
        c.dispatchWorkgroups(x, y ?? 1);
        c.end();
      };
      pass(
        one,
        [
          pic.texture.createView(),
          { buffer: buf },
          { buffer: u },
          { buffer: ru },
        ],
        Math.ceil(words / 64),
        rows + 2 * r + 8,
      );
      if (how.passes) {
        const { search, gather, pick, NW, HEAD } = passes(r, B, how);
        const stop = how.stop ?? 3;
        const chunk = how.chunk ?? 4096;
        const count = Math.ceil(W / 8) * Math.ceil(rows / 8);
        const heads = d.createBuffer({
          size: chunk * 3 * HEAD * 4,
          usage: 128,
        });
        const lists = d.createBuffer({
          size: chunk * 3 * NW * 128,
          usage: 128,
        });
        const uniform = d.createBuffer({ size: 16, usage: 64 | 8 });
        d.queue.submit([e.finish()]);
        const view = {
          0: pic.texture.createView(),
          1: { buffer: buf },
          2: { buffer: u },
          3: out.texture.createView(),
          4: { buffer: heads },
          5: { buffer: uniform },
          6: { buffer: lists },
        };
        const bound = (pipeline, of) =>
          d.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: of.map((binding) => ({
              binding,
              resource: view[binding],
            })),
          });
        const steps = [
          [make(d, search), [1, 2, 4, 5]],
          [make(d, gather), [0, 2, 4, 5, 6]],
          [make(d, pick), [0, 2, 3, 4, 5, 6]],
        ]
          .slice(0, stop)
          .map(([pipeline, of]) => [pipeline, bound(pipeline, of)]);
        for (let from = 0; from < count; from += chunk) {
          const some = Math.min(chunk, count - from);
          d.queue.writeBuffer(uniform, 0, new Uint32Array([from, some, 0, 0]));
          const g = d.createCommandEncoder();
          steps.forEach(([pipeline, group], i) => {
            const c = g.beginComputePass();
            c.setPipeline(pipeline);
            c.setBindGroup(0, group);
            const n = i === 1 ? Math.ceil((some * 3 * NW) / 64) : some;
            if (i === 1)
              c.dispatchWorkgroups(Math.min(n, 1024), Math.ceil(n / 1024));
            else c.dispatchWorkgroups(n);
            c.end();
          });
          d.queue.submit([g.finish()]);
        }
        continue;
      } else if (how.kept || how.even) {
        const chunk = how.chunk ?? 8192;
        const wide = how.even ? (how.wide ?? 8) : 8;
        const count = Math.ceil(W / wide) * Math.ceil(rows / 8);
        const NW = Math.ceil(
          ((2 * r + wide) * (2 * r + 8) - (2 * r + 1) ** 2 + 1) / 32,
        );
        const slabs = d.createBuffer({
          size: chunk * NW * 4 * (24 + wide),
          usage: 128,
        });
        for (let from = 0; from < count; from += chunk) {
          const f = d.createBuffer({ size: 16, usage: 64 | 8 });
          d.queue.writeBuffer(f, 0, new Uint32Array([from, 0, 0, 0]));
          pass(
            two,
            [
              pic.texture.createView(),
              { buffer: buf },
              { buffer: u },
              out.texture.createView(),
              { buffer: slabs },
              { buffer: f },
            ],
            Math.min(chunk, count - from),
          );
        }
      } else {
        pass(
          two,
          [
            pic.texture.createView(),
            { buffer: buf },
            { buffer: u },
            out.texture.createView(),
          ],
          Math.ceil(W / 8),
          Math.ceil(rows / 8),
        );
      }
      d.queue.submit([e.finish()]);
    }
    return out;
  };
})();
