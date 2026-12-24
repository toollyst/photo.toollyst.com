// Ways to gather a lens's iris and to follow a path, timed by turns on one
// device (24 MP), each held to the CPU's own floats on a small picture.
(async () => {
  const { apertureBlur, irisRows, flowField, pathBlur } = api;
  const A = ARGS;
  const adapter = await navigator.gpu.requestAdapter({
    powerPreference: 'high-performance',
  });
  const L = adapter.limits;
  const has = [...adapter.features];
  const i = adapter.info;
  console.log(
    `adapter ${i.vendor} ${i.architecture} ${i.description} | filterable ${has.includes('float32-filterable')} timestamps ${has.includes('timestamp-query')} f16 ${has.includes('shader-f16')} subgroups ${has.includes('subgroups')} | workgroup memory ${L.maxComputeWorkgroupStorageSize} side ${L.maxTextureDimension2D} binding ${L.maxStorageBufferBindingSize}`,
  );
  const filterable = has.includes('float32-filterable');
  const d = await adapter.requestDevice({
    requiredFeatures: filterable ? ['float32-filterable'] : [],
    requiredLimits: {
      maxBufferSize: L.maxBufferSize,
      maxStorageBufferBindingSize: L.maxStorageBufferBindingSize,
      maxTextureDimension2D: L.maxTextureDimension2D,
    },
  });
  d.onuncapturederror = (e) =>
    console.log(`GPU: ${e.error.message.slice(0, 900)}`);
  const linear = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });

  const texture = (w, h, format = 'rgba32float') =>
    d.createTexture({
      size: [w, h],
      format,
      usage: 1 | 2 | 4 | 8, // copy both ways, bound, stored
    });
  const buffer = (data, usage) => {
    const b = d.createBuffer({
      size: Math.max(16, Math.ceil(data.byteLength / 16) * 16),
      usage: usage | 8,
    });
    d.queue.writeBuffer(b, 0, data);
    return b;
  };
  const made = new Map();
  const pipelineOf = (code) => {
    if (!made.has(code))
      made.set(
        code,
        d.createComputePipeline({
          layout: 'auto',
          compute: {
            module: d.createShaderModule({ code }),
            entryPoint: 'main',
          },
        }),
      );
    return made.get(code);
  };
  // One pass: bindings in order, groups [x, y].
  const run = (code, resources, groups) => {
    const pipeline = pipelineOf(code);
    const encoder = d.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(
      0,
      d.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: resources.map((r, binding) => ({
          binding,
          resource:
            r instanceof GPUTexture
              ? r.createView()
              : r instanceof GPUBuffer
                ? { buffer: r }
                : r,
        })),
      }),
    );
    pass.dispatchWorkgroups(...groups);
    pass.end();
    d.queue.submit([encoder.finish()]);
  };
  const over = (t, n = 16) => [Math.ceil(t.width / n), Math.ceil(t.height / n)];

  const COLOR = `
fn linear_of(v: vec3f) -> vec3f { let a = abs(v); return sign(v) * select(pow((a + 0.055) / 1.055, vec3f(2.4)), a / 12.92, a <= vec3f(0.04045)); }
fn encoded_of(l: vec3f) -> vec3f { let a = abs(l); return sign(l) * select(1.055 * pow(a, vec3f(1.0 / 2.4)) - 0.055, a * 12.92, a <= vec3f(0.0031308)); }
fn straight(c: vec4f) -> vec4f { if (c.a <= 0.0) { return vec4f(0.0); } return vec4f(encoded_of(c.rgb / c.a), c.a); }
fn light(c: vec4f) -> vec4f { return vec4f(linear_of(c.rgb) * c.a, c.a); }
`;
  // Encoded straight color, noise on a slope, some see-through.
  const DRAW = `
@group(0) @binding(0) var output: texture_storage_2d<rgba32float, write>;
fn h(p: vec3u) -> f32 { var v = p * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u); v.x += v.y * v.z; return f32(v.x & 0xffffffu) / 16777216.0; }
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = vec2f(id.xy) / vec2f(textureDimensions(output));
  let n = vec3f(h(vec3u(id.xy, 1u)), h(vec3u(id.xy, 2u)), h(vec3u(id.xy, 3u)));
  textureStore(output, id.xy, vec4f(mix(vec3f(s, 1.0 - s.x), n, 0.4), 1.0));
}`;
  const prep = (format) => `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<${format}, write>;
${COLOR}
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(output))) { return; }
  textureStore(output, id.xy, light(textureLoad(input, id.xy, 0)));
}`;

  /* ---- The iris ---- */
  const PARTS = {
    plain: [[1, 1]],
    'cat-eye': [[1, 1]],
    bubble: [
      [1, 1],
      [0.8, -0.55],
    ],
    ring: [
      [1, 1],
      [0.6, -0.9],
    ],
  };
  const rowsOf = (iris, radius) =>
    PARTS[iris.bokeh].map(([scale, weight]) => ({
      weight,
      rows: irisRows(iris, radius, scale),
    }));
  // Each part's spans by row: [a, b, weight, _], 17 rows from -8; and the area.
  const spanTable = (iris, radius) => {
    const parts = rowsOf(iris, radius);
    const out = new Float32Array(4 + 2 * 17 * 4);
    let area = 0;
    parts.forEach(({ weight, rows }, p) => {
      for (const { dy, a, b } of rows) {
        out.set([a, b, weight, 0], 4 + (p * 17 + dy + 8) * 4);
        area += weight * (b - a);
      }
    });
    out.set([radius, area, parts.length, Math.ceil(radius)], 0);
    return out;
  };
  const SPANS = `
struct Iris { radius: f32, area: f32, parts: f32, reach: f32, rows: array<vec4f, 34> }
fn cover(s: vec2f, j: f32) -> f32 { return clamp(min(s.y, j + 0.5) - max(s.x, j - 0.5), 0.0, 1.0); }
`;
  const loops = ({ kind, group = 16, format = 'rgba32float', load }) => `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> iris: Iris;
${COLOR}${SPANS}
@compute @workgroup_size(${group}, ${group}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(input)); let last = size - 1; let at = vec2i(id.xy);
  if (any(at >= size)) { return; }
  let reach = i32(iris.reach);
  var sum = vec4f(0.0); var weight = iris.area;
  ${
    kind === 'cat-eye'
      ? `let mid = vec2f(size) * 0.5; let out = (vec2f(at) + 0.5 - mid) / length(mid) * 1.2 * iris.radius; weight = 0.0;`
      : ''
  }
  for (var dy = -reach; dy <= reach; dy++) {
    var s = iris.rows[dy + 8].xy;
    ${
      kind === 'cat-eye'
        ? `let across = f32(dy) - out.y; if (abs(across) >= iris.radius) { continue; }
    let wide = sqrt(iris.radius * iris.radius - across * across);
    s = vec2f(max(s.x, out.x - wide), min(s.y, out.x + wide));
    if (s.y <= s.x) { continue; } weight += s.y - s.x;`
        : 'if (s.y <= s.x) { continue; }'
    }
    let y = clamp(at.y + dy, 0, last.y);
    let j0 = i32(round(s.x)); let j1 = i32(round(s.y));
    ${
      kind === 'two'
        ? `let t = iris.rows[dy + 25];
    for (var j = j0; j <= j1; j++) {
      let w = cover(s, f32(j)) + t.z * cover(t.xy, f32(j));
      sum += w * textureLoad(input, vec2i(clamp(at.x + j, 0, last.x), y), 0);
    }`
        : `sum += cover(s, f32(j0)) * textureLoad(input, vec2i(clamp(at.x + j0, 0, last.x), y), 0);
    for (var j = j0 + 1; j < j1; j++) { sum += textureLoad(input, vec2i(clamp(at.x + j, 0, last.x), y), 0); }
    if (j1 > j0) { sum += cover(s, f32(j1)) * textureLoad(input, vec2i(clamp(at.x + j1, 0, last.x), y), 0); }`
    }
  }
  if (weight <= 0.0) { sum = textureLoad(input, at, 0); weight = 1.0; }
  textureStore(output, at, straight(sum / weight));
}`;
  // The tile round a workgroup read once into shared memory, from the
  // picture as it is (made light there: no copy of the picture).
  const tile = (lit) => `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> iris: Iris;
${COLOR}${SPANS}
var<workgroup> tile: array<vec4f, 1024>;
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) g: vec3u) {
  let size = vec2i(textureDimensions(input)); let last = size - 1; let at = vec2i(id.xy);
  let start = vec2i(g.xy) * 16 - 8;
  for (var k = 0u; k < 4u; k++) {
    let p = l.xy + vec2u(k & 1u, k >> 1u) * 16u;
    let c = textureLoad(input, clamp(start + vec2i(p), vec2i(0), last), 0);
    tile[p.y * 32u + p.x] = ${lit ? 'c' : 'light(c)'};
  }
  workgroupBarrier();
  if (any(at >= size)) { return; }
  let reach = i32(iris.reach);
  var sum = vec4f(0.0);
  for (var dy = -reach; dy <= reach; dy++) {
    let s = iris.rows[dy + 8].xy;
    if (s.y <= s.x) { continue; }
    let row = (i32(l.y) + 8 + dy) * 32 + i32(l.x) + 8;
    let j0 = i32(round(s.x)); let j1 = i32(round(s.y));
    sum += cover(s, f32(j0)) * tile[row + j0];
    for (var j = j0 + 1; j < j1; j++) { sum += tile[row + j]; }
    if (j1 > j0) { sum += cover(s, f32(j1)) * tile[row + j1]; }
  }
  textureStore(output, at, straight(sum / iris.area));
}`;
  // Two levels of a blur by depth from one gather: the wider's taps, each
  // counted for the narrower too, which two said by the pixel (a slope).
  const depth = `
struct Levels { reach: vec4f, area: vec4f, rows: array<vec4f, 136> }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> levels: Levels;
@group(0) @binding(3) var sharp: texture_2d<f32>;
${COLOR}
fn cover(s: vec2f, j: f32) -> f32 { return clamp(min(s.y, j + 0.5) - max(s.x, j - 0.5), 0.0, 1.0); }
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(input)); let last = size - 1; let at = vec2i(id.xy);
  if (any(at >= size)) { return; }
  let by = DEPTH * 4.0;
  let lo = min(3, i32(floor(by))); let t = by - f32(lo);
  let reach = i32(levels.reach[lo]);
  var a = vec4f(0.0); var b = vec4f(0.0);
  for (var dy = -reach; dy <= reach; dy++) {
    let s = levels.rows[lo * 17 + dy + 8].xy;
    if (s.y <= s.x) { continue; }
    var n = vec2f(9.0, 9.0);
    if (lo > 0) { n = levels.rows[(lo - 1) * 17 + dy + 8].xy; }
    let y = clamp(at.y + dy, 0, last.y);
    let j1 = i32(round(s.y));
    for (var j = i32(round(s.x)); j <= j1; j++) {
      let c = textureLoad(input, vec2i(clamp(at.x + j, 0, last.x), y), 0);
      b += cover(s, f32(j)) * c;
      a += cover(n, f32(j)) * c;
    }
  }
  let near = select(straight(a / levels.area[max(lo - 1, 0)]), textureLoad(sharp, at, 0), lo == 0);
  textureStore(output, at, mix(near, straight(b / levels.area[lo]), t));
}`;
  const levelTable = (iris, radius) => {
    const out = new Float32Array(8 + 136 * 4);
    for (let k = 0; k < 4; k++) {
      const r = (radius * (k + 1)) / 4;
      out[k] = Math.ceil(r);
      for (const { dy, a, b } of irisRows(iris, r)) {
        out.set([a, b], 8 + (k * 17 + dy + 8) * 4);
        out[4 + k] += b - a;
      }
      for (let q = 0; q < 17; q++) {
        const o = 8 + (k * 17 + q) * 4;
        if (out[o] === 0 && out[o + 1] === 0) out.set([9, 9], o);
      }
    }
    return out;
  };
  // The iris as taps: 4 x 4 blocks of one weight (from a picture of their
  // sums), 2 x 2 read at once between their pixels, single pixels.
  const tapsOf = (iris, radius, { blocks, quads }) => {
    const parts = rowsOf(iris, radius);
    const W = new Float64Array(19 * 19);
    let area = 0;
    for (const { weight, rows } of parts)
      for (const { dy, a, b } of rows) {
        area += weight * (b - a);
        for (let j = -9; j <= 9; j++)
          W[(dy + 9) * 19 + j + 9] +=
            weight *
            Math.min(
              1,
              Math.max(0, Math.min(b, j + 0.5) - Math.max(a, j - 0.5)),
            );
      }
    const lists = [[], [], []];
    const take = (n, list, place) => {
      for (let y = 0; y + n <= 19; y++)
        for (let x = 0; x + n <= 19; x++) {
          const w = W[y * 19 + x];
          if (!w) continue;
          let same = true;
          for (let v = 0; v < n; v++)
            for (let u = 0; u < n; u++)
              if (Math.abs(W[(y + v) * 19 + x + u] - w) > 1e-9) same = false;
          if (!same) continue;
          for (let v = 0; v < n; v++)
            for (let u = 0; u < n; u++) W[(y + v) * 19 + x + u] = 0;
          list.push([x - 9, y - 9, w * place, 0]);
        }
    };
    if (blocks) take(4, lists[0], 1);
    if (quads) take(2, lists[1], 4);
    take(1, lists[2], 1);
    const all = lists.flat();
    const table = new Float32Array(4 + 400 * 4);
    table.set([
      lists[0].length,
      lists[0].length + lists[1].length,
      all.length,
      area,
    ]);
    all.forEach((t, k) => {
      table.set(t, 4 + k * 4);
    });
    return { table, counts: lists.map((l) => l.length) };
  };
  const taps = (blocks) => `
struct Taps { ends: vec4f, list: array<vec4f, 400> }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> taps: Taps;
@group(0) @binding(3) var between: sampler;
${blocks ? '@group(0) @binding(4) var summed: texture_2d<f32>;' : ''}
${COLOR}
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(input)); let last = size - 1; let at = vec2i(id.xy);
  if (any(at >= size)) { return; }
  let one = 1.0 / vec2f(size);
  var sum = vec4f(0.0);
  var k = 0;
  ${blocks ? 'for (; k < i32(taps.ends.x); k++) { let t = taps.list[k]; sum += t.z * textureLoad(summed, clamp(at + vec2i(t.xy) + 8, vec2i(0), last + 16), 0); }' : ''}
  for (; k < i32(taps.ends.y); k++) { let t = taps.list[k]; sum += t.z * textureSampleLevel(input, between, (vec2f(at) + t.xy + 1.0) * one, 0.0); }
  for (; k < i32(taps.ends.z); k++) { let t = taps.list[k]; sum += t.z * textureLoad(input, clamp(at + vec2i(t.xy), vec2i(0), last), 0); }
  textureStore(output, at, straight(sum / taps.ends.w));
}`;
  // Sums of the 4 x 4 pixels from each (8 more pixels round the picture).
  const BLOCKS = `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(output))) { return; }
  let last = vec2i(textureDimensions(input)) - 1; let at = vec2i(id.xy) - 8;
  var sum = vec4f(0.0);
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) { sum += textureLoad(input, clamp(at + vec2i(x, y), vec2i(0), last), 0); } }
  textureStore(output, id.xy, sum);
}`;
  // Running sums of a row, begun again every 64 pixels; a span is a read at
  // each end, one more where it crosses, and the pixels its ends fall in.
  const SUMS = `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(16, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let width = textureDimensions(output).x;
  if (id.y >= textureDimensions(output).y) { return; }
  let last = i32(textureDimensions(input).x) - 1;
  var sum = vec4f(0.0);
  for (var x = id.x * 64u; x < min(width, id.x * 64u + 64u); x++) {
    sum += textureLoad(input, vec2i(clamp(i32(x) - 16, 0, last), i32(id.y)), 0);
    textureStore(output, vec2u(x, id.y), sum);
  }
}`;
  const ends = `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> iris: Iris;
@group(0) @binding(3) var sums: texture_2d<f32>;
${COLOR}${SPANS}
// All of the pixels before x (in the sums' own columns) in its 64.
fn before(x: i32, y: i32) -> vec4f { if ((x & 63) == 0) { return vec4f(0.0); } return textureLoad(sums, vec2i(x - 1, y), 0); }
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(input)); let last = size - 1; let at = vec2i(id.xy);
  if (any(at >= size)) { return; }
  let reach = i32(iris.reach);
  var sum = vec4f(0.0);
  for (var p = 0; p < i32(iris.parts); p++) {
    for (var dy = -reach; dy <= reach; dy++) {
      let s = iris.rows[p * 17 + dy + 8];
      if (s.y <= s.x) { continue; }
      let y = clamp(at.y + dy, 0, last.y);
      let u = s.xy + 0.5; let w = floor(u); let f = u - w;
      let x0 = at.x + i32(w.x); let x1 = at.x + i32(w.y);
      var span = f.y * textureLoad(input, vec2i(clamp(x1, 0, last.x), y), 0) - f.x * textureLoad(input, vec2i(clamp(x0, 0, last.x), y), 0)
        + before(x1 + 16, y) - before(x0 + 16, y);
      if (((x0 + 16) >> 6u) != ((x1 + 16) >> 6u)) { span += textureLoad(sums, vec2i((x0 + 16) | 63, y), 0); }
      sum += s.z * span;
    }
  }
  textureStore(output, at, straight(sum / iris.area));
}`;
  // Shrunk by a whole factor (each the mean of its block, made light as read).
  const SHRINK = `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> factor: vec4u;
${COLOR}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(output))) { return; }
  let start = id.xy * factor.x; let to = min(start + factor.x, textureDimensions(input));
  var sum = vec4f(0.0);
  for (var y = start.y; y < to.y; y++) { var row = vec4f(0.0); for (var x = start.x; x < to.x; x++) { row += light(textureLoad(input, vec2u(x, y), 0)); } sum += row; }
  let n = to - start;
  textureStore(output, id.xy, sum / f32(n.x * n.y));
}`;
  const GROW = `
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> factor: vec4u;
${COLOR}
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(output))) { return; }
  let last = vec2f(textureDimensions(input)) - 1.0;
  let f = clamp((vec2f(id.xy) + 0.5) / f32(factor.x) - 0.5, vec2f(0.0), last);
  let i = floor(f); let k = f - i; let a = vec2u(i); let b = vec2u(min(i + 1.0, last));
  let top = mix(textureLoad(input, a, 0), textureLoad(input, vec2u(b.x, a.y), 0), k.x);
  let bottom = mix(textureLoad(input, vec2u(a.x, b.y), 0), textureLoad(input, b, 0), k.x);
  textureStore(output, id.xy, straight(mix(top, bottom, k.y)));
}`;

  /* ---- The path ---- */
  // Offsets from the pixel, not places: floats keep more of a small number.
  const follow = ({ flow, color, steps }) => `
struct Values { steps: f32, step: f32, columns: f32, rows: f32 }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var output: texture_storage_2d<rgba32float, write>;
@group(0) @binding(2) var<uniform> values: Values;
@group(0) @binding(3) var ways: texture_2d<f32>;
@group(0) @binding(4) var between: sampler;
fn colored(p: vec2i) -> vec4f { let c = textureLoad(input, p, 0); return ${color === 'hardware' ? 'c' : 'vec4f(c.rgb * c.a, c.a)'}; }
@compute @workgroup_size(16, 16) fn main(@builtin(global_invocation_id) id: vec3u) {
  _ = between; _ = values;
  let size = vec2i(textureDimensions(input)); let last = size - 1; let at = vec2i(id.xy);
  if (any(at >= size)) { return; }
  let most = vec2f(values.columns, values.rows) - 1.001;
  let cell = at / 8; let part = vec2f(at - cell * 8);
  var off = vec2f(0.0);
  var sum = colored(at);
  let steps = i32(values.steps);
  for (var s = 0; s < steps; s++) {
    ${
      flow === 'hardware'
        ? `let g = clamp((vec2f(at) + off) / 8.0, vec2f(0.0), most);
    let way = textureSampleLevel(ways, between, (g + 0.5) / vec2f(values.columns, values.rows), 0.0).xy;`
        : `let q = (part + off) / 8.0; let w0 = floor(q); var i = cell + vec2i(w0); var k = q - w0;
    let low = i < vec2i(0); let high = i > vec2i(most);
    i = select(select(i, vec2i(most), high), vec2i(0), low);
    k = select(select(k, vec2f(0.999), high), vec2f(0.0), low);
    let top = mix(textureLoad(ways, i, 0).xy, textureLoad(ways, i + vec2i(1, 0), 0).xy, k.x);
    let bottom = mix(textureLoad(ways, i + vec2i(0, 1), 0).xy, textureLoad(ways, i + vec2i(1, 1), 0).xy, k.x);
    let way = mix(top, bottom, k.y);`
    }
    off -= way * values.step;
    ${
      color === 'hardware'
        ? `sum += textureSampleLevel(input, between, (vec2f(at) + off + 0.5) / vec2f(size), 0.0);`
        : `let f = floor(off); let h = off - f; let a = at + vec2i(f);
    let x0 = clamp(a.x, 0, last.x); let x1 = clamp(a.x + 1, 0, last.x); let y0 = clamp(a.y, 0, last.y); let y1 = clamp(a.y + 1, 0, last.y);
    sum += mix(mix(colored(vec2i(x0, y0)), colored(vec2i(x1, y0)), h.x), mix(colored(vec2i(x0, y1)), colored(vec2i(x1, y1)), h.x), h.y);`
    }
  }
  sum /= f32(steps + 1);
  if (sum.a <= 0.0) { textureStore(output, at, vec4f(0.0)); return; }
  textureStore(output, at, vec4f(sum.rgb / sum.a, sum.a));
}`;
  // The way at each cell from every piece of the lines (one line here).
  const FLOW = `
struct Values { width: f32, height: f32, near: f32, count: f32 }
@group(0) @binding(0) var output: texture_storage_2d<rg32float, write>;
@group(0) @binding(1) var<uniform> values: Values;
@group(0) @binding(2) var<storage, read> points: array<vec2f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(output))) { return; }
  let p = min(vec2f(values.width, values.height), vec2f(id.xy) * 8.0);
  var best = 1e30; var way = vec2f(0.0);
  var a = points[0] - p;
  for (var k = 1u; k < u32(values.count); k++) {
    let b = points[k] - p; let v = b - a; let l = dot(v, v);
    let t = clamp(-dot(a, v) / l, 0.0, 1.0);
    let n = select(a + v * t, b, t >= 1.0); let far = dot(n, n);
    if (far < best) { best = far; way = v; }
    a = b;
  }
  textureStore(output, id.xy, vec4f(normalize(way), 0.0, 0.0));
}`;
  const curve = (n) => [
    {
      closed: false,
      points: Array.from({ length: n }, (_, k) => {
        const x = 0.05 + (0.9 * k) / (n - 1);
        const y = 0.5 + 0.35 * Math.sin(k * 1.1);
        const g = 0.3 / (n - 1);
        return {
          x,
          y,
          in: { x: x - g, y: y - 0.05 },
          out: { x: x + g, y: y + 0.05 },
        };
      }),
    },
  ];

  const floats = async (t) => {
    const row = Math.ceil((t.width * 16) / 256) * 256;
    const b = d.createBuffer({ size: row * t.height, usage: 9 });
    const e = d.createCommandEncoder();
    e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [
      t.width,
      t.height,
    ]);
    d.queue.submit([e.finish()]);
    await b.mapAsync(1);
    const all = new Float32Array(b.getMappedRange());
    const out = new Float32Array(t.width * t.height * 4);
    for (let y = 0; y < t.height; y++)
      out.set(
        all.subarray((y * row) / 4, (y * row) / 4 + t.width * 4),
        y * t.width * 4,
      );
    b.destroy();
    return out;
  };

  const HEX = { blades: 6, curvature: 0, rotation: 0, bokeh: 'plain' };
  const of = (bokeh) => ({ ...HEX, bokeh });
  // Everything a size needs, and each way by name.
  const setUp = (w, h, input) => {
    const out = texture(w, h);
    const lit = texture(w, h);
    const half = texture(w, h, 'rgba16float');
    const more = texture(w + 16, h + 16);
    const sums = texture(w + 32, h);
    run(prep('rgba32float'), [input, lit], over(lit));
    run(prep('rgba16float'), [input, half], over(half));
    const spans = (iris, r) => buffer(spanTable(iris, r), 64);
    const direct = (kind, r, extra = {}, from = lit) => {
      const table = spans(extra.iris ?? HEX, r);
      const code = loops({ kind, ...extra });
      return () => run(code, [from, out, table], over(out, extra.group ?? 16));
    };
    const listed = (iris, r, how, from = lit) => {
      const { table, counts } = tapsOf(iris, r, how);
      const b = buffer(table, 64);
      const go = () => {
        if (how.blocks) run(BLOCKS, [from, more], over(more));
        run(
          taps(how.blocks),
          [from, out, b, linear, ...(how.blocks ? [more] : [])],
          over(out),
        );
      };
      go.note = `${counts} taps`;
      return go;
    };
    const tiled = (from, r) => {
      const table = spans(HEX, r);
      return () => run(tile(from === lit), [from, out, table], over(out));
    };
    const summed = (iris, r) => {
      const table = spans(iris, r);
      return () => {
        run(
          SUMS,
          [lit, sums],
          [Math.ceil(sums.width / 1024), Math.ceil(h / 8)],
        );
        run(ends, [lit, out, table, sums], over(out));
      };
    };
    const byDepth = (r, slope) => {
      const table = buffer(levelTable(HEX, r), 64);
      const code = depth.replace('DEPTH', slope);
      return () => run(code, [lit, out, table, input], over(out));
    };
    const shrunk = (factor, back) => {
      const small = texture(Math.ceil(w / factor), Math.ceil(h / factor));
      const f = buffer(new Uint32Array([factor, 0, 0, 0]), 64);
      return () => {
        run(SHRINK, [input, small, f], over(small, 8));
        if (back) run(GROW, [small, out, f], over(out));
      };
    };
    const field = flowField(w, h, curve(20));
    const ways = texture(field.columns, field.rows, 'rg32float');
    const flat = new Float32Array(field.dx.length * 2);
    field.dx.forEach((v, k) => {
      flat.set([v, field.dy[k]], k * 2);
    });
    d.queue.writeTexture(
      { texture: ways },
      flat,
      { bytesPerRow: field.columns * 8 },
      [field.columns, field.rows],
    );
    const path = (distance, how) => {
      const steps = how.steps ?? Math.min(32, Math.ceil(distance));
      const v = buffer(
        new Float32Array([steps, distance / steps, field.columns, field.rows]),
        64,
      );
      const code = follow(how);
      return () => run(code, [input, out, v, ways, linear], over(out));
    };
    const flow = (count) => {
      const points = new Float32Array((count + 1) * 2);
      for (let k = 0; k <= count; k++)
        points.set(
          [
            w * (0.05 + (0.9 * k) / count),
            h * (0.5 + 0.35 * Math.sin((k / count) * 21)),
          ],
          k * 2,
        );
      const v = buffer(
        new Float32Array([w, h, (Math.min(w, h) * 0.002) ** 2, count + 1]),
        64,
      );
      const p = buffer(points, 128);
      const to = texture(field.columns, field.rows, 'rg32float');
      return () => run(FLOW, [to, v, p], over(to, 8));
    };
    const ways2 = {
      'make light': () => () =>
        run(prep('rgba32float'), [input, lit], over(lit)),
      'iris 8 direct': () => direct('plain', 8),
      'iris 8 direct, groups of 8': () => direct('plain', 8, { group: 8 }),
      'iris 8 direct, half floats': () => direct('plain', 8, {}, half),
      'iris 8 shared tile': () => tiled(lit, 8),
      'iris 8 shared tile, made light there': () => tiled(input, 8),
      'iris 7.5 direct': () => direct('plain', 7.5),
      'iris 8 quads': () => listed(HEX, 8, { quads: true }),
      'iris 8 quads, half floats': () => listed(HEX, 8, { quads: true }, half),
      'iris 8 blocks of 4 and quads': () =>
        listed(HEX, 8, { blocks: true, quads: true }),
      'iris 8 blocks of 4, no sampler': () => listed(HEX, 8, { blocks: true }),
      'iris 8 one by one': () => listed(HEX, 8, {}),
      'iris 8 row sums': () => summed(HEX, 8),
      'ring 8 direct': () => direct('two', 8, { iris: of('ring') }),
      'ring 8 blocks and quads': () =>
        listed(of('ring'), 8, { blocks: true, quads: true }),
      'ring 8 row sums': () => summed(of('ring'), 8),
      'cat eye 8 direct': () => direct('cat-eye', 8, { iris: of('cat-eye') }),
      'iris 4 direct': () => direct('plain', 4),
      'depth 2,4,6,8 all far': () => byDepth(8, '0.9'),
      'depth 2,4,6,8 a slope': () => byDepth(8, '(f32(at.x) / f32(size.x))'),
      'shrink 2': () => shrunk(2, false),
      'shrink 18': () => shrunk(18, false),
      'shrink 18 and grow': () => shrunk(18, true),
      'shrink 1000': () => shrunk(1000, false),
      'path 120': () => path(120, {}),
      'path 120, flow by hardware': () => path(120, { flow: 'hardware' }),
      'path 120, both by hardware': () =>
        path(120, { flow: 'hardware', color: 'hardware' }),
      'path 300': () => path(300, {}),
      'path 300, 128 steps': () => path(300, { steps: 128 }),
      'path 1000': () => path(1000, {}),
      'flow of 4772 pieces': () => flow(4772),
      'flow of 40000 pieces': () => flow(40000),
    };
    return { out, ways: ways2, field };
  };

  /* Held to the CPU on a small picture, bright points among it. */
  if (A.check) {
    const [w, h] = A.check;
    const input = texture(w, h);
    run(DRAW, [input], over(input));
    const at0 = await floats(input);
    for (const [x, y, v] of A.points ?? []) {
      at0.set([v, v, v, 1], (y * w + x) * 4);
      at0.set([0.5, 0.2, 0.1, 0.3], (y * w + x + 40) * 4);
    }
    d.queue.writeTexture({ texture: input }, at0, { bytesPerRow: w * 16 }, [
      w,
      h,
    ]);
    const lin = (v) =>
      v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    const enc = (v) =>
      v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    const planes = (light) => {
      const data = Float32Array.from(at0);
      for (let k = 0; k < data.length; k += 4) {
        for (let c = 0; c < 3; c++)
          data[k + c] = (light ? lin(data[k + c]) : data[k + c]) * data[k + 3];
      }
      return { width: w, height: h, data };
    };
    const lit = planes(true);
    const flat = planes(false);
    const straight = ({ data }, light) => {
      const out = new Float32Array(data.length);
      for (let k = 0; k < data.length; k += 4) {
        out[k + 3] = data[k + 3];
        if (data[k + 3] > 0)
          for (let c = 0; c < 3; c++)
            out[k + c] = light
              ? enc(data[k + c] / data[k + 3])
              : data[k + c] / data[k + 3];
      }
      return out;
    };
    const mine = setUp(w, h, input);
    const cpu = {
      'iris 8': () => straight(apertureBlur(lit, 8, HEX), true),
      'iris 7.5': () => straight(apertureBlur(lit, 7.5, HEX), true),
      'iris 4': () => straight(apertureBlur(lit, 4, HEX), true),
      'ring 8': () => straight(apertureBlur(lit, 8, of('ring')), true),
      'cat eye 8': () => straight(apertureBlur(lit, 8, of('cat-eye')), true),
      'path 120': () => straight(pathBlur(flat, curve(20), 120, false), false),
      'path 300': () => straight(pathBlur(flat, curve(20), 300, false), false),
      'path 1000': () =>
        straight(pathBlur(flat, curve(20), 1000, false), false),
    };
    const kept = {};
    for (const [name, make] of Object.entries(mine.ways)) {
      const key = Object.keys(cpu).find((k) => name.startsWith(k));
      if (
        !key ||
        name.includes('128') ||
        (A.only && !A.only.some((o) => name.includes(o)))
      )
        continue;
      kept[key] ??= cpu[key]();
      make()();
      const got = await floats(mine.out);
      let worst = 0,
        over1 = 0,
        where = 0;
      for (let k = 0; k < got.length; k++) {
        const want = kept[key][k];
        const apart =
          (Math.abs(got[k] - want) / Math.max(1, Math.abs(want))) * 4096;
        if (!(apart <= 1)) over1++;
        if (!(apart <= worst)) {
          worst = apart;
          where = k;
        }
      }
      console.log(
        `check ${name}: worst ${worst.toFixed(4)} of the limit, floats past it ${over1} (at ${(where >> 2) % w},${Math.floor((where >> 2) / w)}: ${got[where]} for ${kept[key][where]})`,
      );
    }
    input.destroy();
  }

  /* Timed by turns at full size. */
  if (A.time) {
    const [w, h] = A.time;
    const input = texture(w, h);
    run(DRAW, [input], over(input));
    const s0 = performance.now();
    const mine = setUp(w, h, input);
    await d.queue.onSubmittedWorkDone();
    console.log(`set up in ${Math.round(performance.now() - s0)} ms`);
    const names = Object.keys(mine.ways).filter(
      (n) => !A.only || A.only.some((o) => n.includes(o)),
    );
    const goes = names.map((n) => mine.ways[n]());
    const ms = names.map(() => []);
    for (let round = 0; round <= (A.rounds ?? 5); round++)
      for (let k = 0; k < names.length; k++) {
        const s = performance.now();
        goes[k]();
        await d.queue.onSubmittedWorkDone();
        ms[k].push(performance.now() - s);
      }
    names.forEach((n, k) => {
      const [first, ...rest] = ms[k];
      const sorted = [...rest].sort((a, b) => a - b);
      console.log(
        `${w}x${h} ${n}: ${sorted[sorted.length >> 1].toFixed(0)} ms (${sorted[0].toFixed(0)}-${sorted.at(-1).toFixed(0)}), first ${first.toFixed(0)}${goes[k].note ? `, ${goes[k].note}` : ''}`,
      );
    });
  }
  return 'done';
})();
