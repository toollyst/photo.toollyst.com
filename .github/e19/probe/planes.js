// The median by bit planes, a prototype: globalThis.planes(device, picture, r, how)
globalThis.planes = (() => {
  const WG = 32;
  const planeCode = (B) => `
struct P { width:i32, height:i32, top:i32, rows:i32, words:u32, planes:u32, goal:u32, low:i32, pad:i32, radius:i32, a:u32, b:u32 }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> bits: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
  // One word of 32 pixels, one row.
  if (id.x >= p.words || i32(id.y) >= p.rows + 2 * p.radius) { return; }
  let y = clamp(p.top - p.radius + i32(id.y), 0, p.height - 1);
  var out: array<vec3u, ${B}>;
  let most = vec3u((1u << ${B}u) - 1u);
  for (var i = 0; i < 32; i++) {
    let x = clamp(i32(id.x) * 32 + i - p.pad, 0, p.width - 1);
    let v = vec3i(round(clamp(textureLoad(input, vec2i(x, y), 0).rgb * 4080.0, vec3f(-2e9), vec3f(2e9))));
    let k = select(min(bitcast<vec3u>(v) - vec3u(bitcast<u32>(p.low)), most), vec3u(0u), v < vec3i(p.low));
    for (var b = 0; b < ${B}; b++) { out[b] |= ((k >> vec3u(u32(b))) & vec3u(1u)) << vec3u(u32(i)); }
  }
  let at = (id.y * p.words + id.x) * ${3 * B}u;
  for (var b = 0; b < ${B}; b++) { for (var c = 0; c < 3; c++) { bits[at + u32(c * ${B} + b)] = out[b][c]; } }
}`;
  const range = (n) => Array.from({ length: n }, (_, i) => i);
  // One thread takes `across` pixels side by side: their windows lie in the same word.
  const pickCode = (r, B, how) => {
    const rows = 2 * r + 1;
    const across = how.across ?? 1;
    const two = how.two && r <= 7 && across === 1;
    const count = two ? Math.ceil(rows / 2) : rows;
    const full = 2 ** rows - 1;
    const start = (j, n) =>
      two && 2 * j + 1 < rows ? full * 65537 : full * 2 ** n;
    const word = (j) =>
      two
        ? 2 * j + 1 < rows
          ? `(row(at, ${2 * j}u, s) & ${full}u) | (row(at, ${2 * j + 1}u, s) << 16u)`
          : `row(at, ${2 * j}u, s)`
        : `row(at, ${j}u, s)`;
    const lines = (n, f, by = '\n      ') => range(n).map(f).join(by);
    return `
struct P { width:i32, height:i32, top:i32, rows:i32, words:u32, planes:u32, goal:u32, low:i32, pad:i32, radius:i32, a:u32, b:u32 }
@group(0) @binding(0) var input: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> bits: array<u32>;
@group(0) @binding(2) var<uniform> p: P;
@group(0) @binding(3) var output: texture_storage_2d<rgba32float, write>;
var<private> stride: u32;
fn row(at: u32, j: u32, s: u32) -> u32 {
  let i = at + j * stride;
  return (bits[i] >> s) | ((bits[i + ${3 * B}u] << 1u) << (31u - s));
}
@compute @workgroup_size(${WG / across}, ${how.high ?? 2})
fn main(@builtin(global_invocation_id) id: vec3u) {
  let x = i32(id.x) * ${across}; let y = i32(id.y);
  if (x >= p.width || y >= p.rows) { return; }
  stride = p.words * ${3 * B}u;
  let left = u32(x + p.pad - ${r});
  let s = left & 31u;
  let here = vec2i(x, y + p.top);
  ${lines(across, (n) => `var made${n} = vec4f(0.0);`)}
  for (var c = 0u; c < 3u; c++) {
    let home = u32(y) * stride + (left >> 5u) * ${3 * B}u + c * ${B}u;
    ${lines(across, (n) => `var rank${n} = p.goal; var key${n} = 0u; ${lines(count, (j) => `var a${n}_${j} = ${start(j, n)}u;`, ' ')}`)}
    for (var b = ${B}; b > 0; b--) {
      let at = home + u32(b - 1);
      ${lines(count, (j) => `let w${j} = ~(${word(j)});`)}
      ${lines(
        across,
        (n) => `{
      ${lines(count, (j) => `let z${j} = a${n}_${j} & w${j};`)}
      let n = ${lines(count, (j) => `countOneBits(z${j})`, ' + ')};
      let one = rank${n} >= n;
      rank${n} -= select(0u, n, one);
      key${n} = (key${n} << 1u) | select(0u, 1u, one);
      ${lines(count, (j) => `a${n}_${j} = select(z${j}, a${n}_${j} ^ z${j}, one);`)}
      }`,
      )}
    }
    ${lines(across, (n) => `made${n}[c] = f32(p.low + i32(key${n})) / 4080.0;`)}
  }
  ${lines(across, (n) => `if (x + ${n} < p.width) { let to = here + vec2i(${n}, 0); made${n}.a = textureLoad(input, to, 0).a; textureStore(output, to, made${n}); }`)}
}`;
  };
  const cache = new Map();
  const make = (d, code) => {
    let q = cache.get(code);
    if (!q) {
      q = d.createComputePipeline({
        layout: 'auto',
        compute: { module: d.createShaderModule({ code }), entryPoint: 'main' },
      });
      cache.set(code, q);
    }
    return q;
  };
  return async (d, pic, r, how = {}) => {
    const { newPicture } = api;
    const { width: W, height: H } = pic;
    const B = how.B ?? 13;
    const pad = 32,
      words = Math.ceil((W + 2 * pad) / 32) + 1;
    const rowBytes = words * 3 * B * 4;
    const band = Math.min(
      H,
      Math.max(32, Math.floor((how.bytes ?? 96e6) / rowBytes) - 2 * r),
    );
    const buf = d.createBuffer({ size: rowBytes * (band + 2 * r), usage: 128 });
    const out = newPicture(d, W, H);
    const A = make(d, planeCode(B)),
      Q = make(d, pickCode(r, B, how));
    const goal = ((2 * r + 1) ** 2 - 1) / 2;
    for (let top = 0; top < H; top += band) {
      const rows = Math.min(band, H - top);
      const u = d.createBuffer({ size: 48, usage: 64 | 8 });
      d.queue.writeBuffer(
        u,
        0,
        new Int32Array([W, H, top, rows, words, B, goal, -1024, pad, r, 0, 0]),
      );
      const e = d.createCommandEncoder();
      let c = e.beginComputePass();
      c.setPipeline(A);
      c.setBindGroup(
        0,
        d.createBindGroup({
          layout: A.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: pic.texture.createView() },
            { binding: 1, resource: { buffer: buf } },
            { binding: 2, resource: { buffer: u } },
          ],
        }),
      );
      c.dispatchWorkgroups(Math.ceil(words / 64), rows + 2 * r);
      c.end();
      c = e.beginComputePass();
      c.setPipeline(Q);
      c.setBindGroup(
        0,
        d.createBindGroup({
          layout: Q.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: pic.texture.createView() },
            { binding: 1, resource: { buffer: buf } },
            { binding: 2, resource: { buffer: u } },
            { binding: 3, resource: out.texture.createView() },
          ],
        }),
      );
      c.dispatchWorkgroups(
        Math.ceil(W / WG),
        Math.ceil(rows / (how.high ?? 2)),
      );
      c.end();
      d.queue.submit([e.finish()]);
    }
    return out;
  };
})();
