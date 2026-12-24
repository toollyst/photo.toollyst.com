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
      two = make(d, code(r, B));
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
        c.dispatchWorkgroups(x, y);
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
      d.queue.submit([e.finish()]);
    }
    return out;
  };
})();
