/*
 * Worker only. Doubles on the GPU, in integers: WGSL has no f64, but a
 * filter that decides by a number the CPU works out in doubles (which
 * of four boxes is flattest, which side of a level a pixel's light
 * falls) decides the same on the GPU only from the same double. A
 * double is its IEEE bits, `vec2u(high word, low word)`; add, subtract
 * and multiply round to nearest, ties to even, as JavaScript's numbers
 * do, and `f32_of_d` rounds to a float as a `Float32Array` stores it.
 * Integers throughout, because a compiler may fuse or reorder float
 * arithmetic (`blur.ts` keeps its sums so too). Subnormal doubles count
 * as 0 (a float's are normal doubles: kept); infinities and NaN go as
 * they do in JavaScript.
 *
 * `WGSL_F64` is the code; `f64Parts` gives a double as four whole f32s
 * a pass can take in its values (`d_of_parts` puts them back).
 */

export const WGSL_F64 = /* wgsl */ `
// 64-bit unsigned integers: vec2u(high, low).
fn u64_add(a: vec2u, b: vec2u) -> vec2u {
  let lo = a.y + b.y;
  return vec2u(a.x + b.x + select(0u, 1u, lo < a.y), lo);
}
fn u64_sub(a: vec2u, b: vec2u) -> vec2u {
  return vec2u(a.x - b.x - select(0u, 1u, a.y < b.y), a.y - b.y);
}
fn u64_shl(a: vec2u, n: u32) -> vec2u {
  if (n == 0u) { return a; }
  if (n >= 64u) { return vec2u(0u); }
  if (n >= 32u) { return vec2u(a.y << (n - 32u), 0u); }
  return vec2u((a.x << n) | (a.y >> (32u - n)), a.y << n);
}
fn u64_shr(a: vec2u, n: u32) -> vec2u {
  if (n == 0u) { return a; }
  if (n >= 64u) { return vec2u(0u); }
  if (n >= 32u) { return vec2u(0u, a.x >> (n - 32u)); }
  return vec2u(a.x >> n, (a.y >> n) | (a.x << (32u - n)));
}
// Shifted right, a 1 in the lowest bit if any 1 fell off (for rounding).
fn u64_shr_sticky(a: vec2u, n: u32) -> vec2u {
  if (n == 0u) { return a; }
  let out = u64_shr(a, n);
  let lost = any(u64_shl(out, min(n, 64u)) != a) || (n >= 64u && any(a != vec2u(0u)));
  return vec2u(out.x, out.y | select(0u, 1u, lost));
}
fn u64_clz(a: vec2u) -> u32 {
  if (a.x != 0u) { return countLeadingZeros(a.x); }
  return 32u + countLeadingZeros(a.y);
}
fn u64_less(a: vec2u, b: vec2u) -> bool {
  return a.x < b.x || (a.x == b.x && a.y < b.y);
}
fn u64_zero(a: vec2u) -> bool { return a.x == 0u && a.y == 0u; }

// A double taken apart: negative, its exponent e and its 53-bit
// mantissa m (bit 52 set), worth m * 2^(e - 52); m 0 for zero.
struct Dparts { neg: bool, e: i32, m: vec2u }

fn d_parts(d: vec2u) -> Dparts {
  let biased = i32((d.x >> 20u) & 0x7ffu);
  if (biased == 0) { return Dparts((d.x >> 31u) == 1u, 0, vec2u(0u)); }
  return Dparts((d.x >> 31u) == 1u, biased - 1023, vec2u((d.x & 0xfffffu) | 0x100000u, d.y));
}

// The double nearest m * 2^(e - 63), m's top bit (63) set, the bits below
// the 53 kept (and a 1 in bit 0 for any lost before) deciding the rounding.
fn d_round(neg: bool, e0: i32, m: vec2u) -> vec2u {
  let sign = select(0u, 0x80000000u, neg);
  var e = e0;
  var q = u64_shr(m, 11u);
  let rest = m.y & 0x7ffu;
  if (rest > 0x400u || (rest == 0x400u && (q.y & 1u) == 1u)) {
    q = u64_add(q, vec2u(0u, 1u));
    if ((q.x >> 21u) != 0u) {
      q = u64_shr(q, 1u);
      e += 1;
    }
  }
  let biased = e + 1023;
  if (biased >= 2047) { return vec2u(sign | 0x7ff00000u, 0u); }
  if (biased <= 0) { return vec2u(sign, 0u); }
  return vec2u(sign | (u32(biased) << 20u) | (q.x & 0xfffffu), q.y);
}

const D_ZERO = vec2u(0u);
const D_NAN = vec2u(0x7ff80000u, 0u);

// An infinity or NaN; NaN; a NaN quieted, as the CPU passes one on.
fn d_special(a: vec2u) -> bool { return (a.x & 0x7ff00000u) == 0x7ff00000u; }
fn d_nan(a: vec2u) -> bool { return d_special(a) && ((a.x & 0xfffffu) != 0u || a.y != 0u); }
fn d_quiet(a: vec2u) -> vec2u { return vec2u(a.x | 0x80000u, a.y); }

fn d_neg(a: vec2u) -> vec2u { return vec2u(a.x ^ 0x80000000u, a.y); }
fn d_is_zero(a: vec2u) -> bool { return (a.x & 0x7ff00000u) == 0u; }

fn d_of_f32(f: f32) -> vec2u {
  let bits = bitcast<u32>(f);
  let sign = bits & 0x80000000u;
  let biased = (bits >> 23u) & 0xffu;
  let m = bits & 0x7fffffu;
  if (biased == 0u) {
    if (m == 0u) { return vec2u(sign, 0u); }
    // Subnormal: a normal double, its first 1 (bit p) the leading bit.
    let p = 31u - countLeadingZeros(m);
    let rest = u64_shl(vec2u(0u, m ^ (1u << p)), 52u - p);
    return vec2u(sign | ((p + 874u) << 20u) | rest.x, rest.y);
  }
  if (biased == 255u) { return vec2u(sign | 0x7ff00000u | (m >> 3u), m << 29u); }
  return vec2u(sign | ((biased + 896u) << 20u) | (m >> 3u), m << 29u);
}

fn d_of_u32(u: u32) -> vec2u {
  if (u == 0u) { return D_ZERO; }
  let lz = countLeadingZeros(u);
  return d_round(false, 31 - i32(lz), vec2u(u << lz, 0u));
}

fn d_of_i32(i: i32) -> vec2u {
  let d = d_of_u32(u32(abs(i)));
  return select(d, d_neg(d), i < 0);
}

// A sum kept as 32 bits of whole (two's complement) and 32 of fraction.
fn d_of_fixed(whole: i32, fraction: u32) -> vec2u {
  let neg = whole < 0;
  var m = vec2u(u32(whole), fraction);
  if (neg) { m = u64_sub(vec2u(0u), m); }
  if (u64_zero(m)) { return D_ZERO; }
  let lz = u64_clz(m);
  return d_round(neg, 31 - i32(lz), u64_shl(m, lz));
}

// The four whole f32s of \`f64Parts\`.
fn d_of_parts(p: vec4f) -> vec2u {
  return vec2u((u32(p.x) << 16u) | u32(p.y), (u32(p.z) << 16u) | u32(p.w));
}

fn d_add(a: vec2u, b: vec2u) -> vec2u {
  if (d_special(a) || d_special(b)) {
    if (d_nan(a)) { return d_quiet(a); }
    if (d_nan(b)) { return d_quiet(b); }
    if (d_special(a) && d_special(b) && a.x != b.x) { return D_NAN; }
    return select(b, a, d_special(a));
  }
  if (d_is_zero(a)) {
    if (d_is_zero(b)) { return vec2u(a.x & b.x & 0x80000000u, 0u); }
    return b;
  }
  if (d_is_zero(b)) { return a; }
  var x = d_parts(a);
  var y = d_parts(b);
  // x the larger in size.
  if (y.e > x.e || (y.e == x.e && u64_less(x.m, y.m))) {
    let t = x;
    x = y;
    y = t;
  }
  // Mantissas with their top bit at 62: room for a carry and 10 bits
  // below for rounding.
  let mx = u64_shl(x.m, 10u);
  let my = u64_shr_sticky(u64_shl(y.m, 10u), u32(min(x.e - y.e, 64)));
  var m: vec2u;
  if (x.neg == y.neg) {
    m = u64_add(mx, my);
  } else {
    m = u64_sub(mx, my);
    if (u64_zero(m)) { return D_ZERO; }
  }
  let lz = u64_clz(m);
  return d_round(x.neg, x.e + 1 - i32(lz), u64_shl(m, lz));
}

fn d_sub(a: vec2u, b: vec2u) -> vec2u { return d_add(a, d_neg(b)); }

fn d_mul(a: vec2u, b: vec2u) -> vec2u {
  let neg = ((a.x ^ b.x) >> 31u) == 1u;
  if (d_special(a) || d_special(b)) {
    if (d_nan(a)) { return d_quiet(a); }
    if (d_nan(b)) { return d_quiet(b); }
    if (d_is_zero(a) || d_is_zero(b)) { return D_NAN; }
    return vec2u(select(0u, 0x80000000u, neg) | 0x7ff00000u, 0u);
  }
  if (d_is_zero(a) || d_is_zero(b)) { return vec2u(select(0u, 0x80000000u, neg), 0u); }
  let x = d_parts(a);
  let y = d_parts(b);
  // The 106-bit product in sixteen-bit columns.
  var p = array<u32, 4>(x.m.y & 0xffffu, x.m.y >> 16u, x.m.x & 0xffffu, x.m.x >> 16u);
  var q = array<u32, 4>(y.m.y & 0xffffu, y.m.y >> 16u, y.m.x & 0xffffu, y.m.x >> 16u);
  var c = array<u32, 9>(0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u);
  for (var i = 0u; i < 4u; i++) {
    for (var j = 0u; j < 4u; j++) {
      let t = p[i] * q[j];
      c[i + j] += t & 0xffffu;
      c[i + j + 1u] += t >> 16u;
    }
  }
  for (var k = 0u; k < 8u; k++) {
    c[k + 1u] += c[k] >> 16u;
    c[k] = c[k] & 0xffffu;
  }
  let w0 = c[0] | (c[1] << 16u);
  let w1 = c[2] | (c[3] << 16u);
  let w2 = c[4] | (c[5] << 16u);
  let w3 = c[6] | (c[7] << 16u);
  // Its top bit is 105 or 104: brought to 63.
  let top = (w3 >> 9u) != 0u;
  let t = select(9u, 10u, top);
  let hi = (w2 >> t) | (w3 << (32u - t));
  let lo = (w1 >> t) | (w2 << (32u - t));
  let lost = w0 != 0u || (w1 & ((1u << t) - 1u)) != 0u;
  return d_round(neg, x.e + y.e + select(0, 1, top), vec2u(hi, lo | select(0u, 1u, lost)));
}

fn d_div(a: vec2u, b: vec2u) -> vec2u {
  let neg = ((a.x ^ b.x) >> 31u) == 1u;
  let sign = select(0u, 0x80000000u, neg);
  if (d_nan(a)) { return d_quiet(a); }
  if (d_nan(b)) { return d_quiet(b); }
  if (d_special(a)) { return select(vec2u(sign | 0x7ff00000u, 0u), D_NAN, d_special(b)); }
  if (d_special(b)) { return vec2u(sign, 0u); }
  if (d_is_zero(b)) { return select(vec2u(sign | 0x7ff00000u, 0u), D_NAN, d_is_zero(a)); }
  if (d_is_zero(a)) { return vec2u(sign, 0u); }
  let x = d_parts(a);
  let y = d_parts(b);
  var r = x.m;
  var e = x.e - y.e;
  if (u64_less(r, y.m)) {
    r = u64_shl(r, 1u);
    e -= 1;
  }
  // Long division: 64 bits of the quotient, the first 1, and a 1 at the
  // bottom if anything is left over.
  var q = vec2u(0u);
  for (var i = 0u; i < 64u; i++) {
    q = u64_shl(q, 1u);
    if (!u64_less(r, y.m)) {
      r = u64_sub(r, y.m);
      q.y = q.y | 1u;
    }
    r = u64_shl(r, 1u);
  }
  if (!u64_zero(r)) { q.y = q.y | 1u; }
  return d_round(neg, e, q);
}

fn d_less(a: vec2u, b: vec2u) -> bool {
  if (d_nan(a) || d_nan(b)) { return false; }
  if (d_is_zero(a) && d_is_zero(b)) { return false; }
  let ka = select(vec2u(a.x | 0x80000000u, a.y), ~a, (a.x >> 31u) == 1u);
  let kb = select(vec2u(b.x | 0x80000000u, b.y), ~b, (b.x >> 31u) == 1u);
  return u64_less(ka, kb);
}

// The f32 nearest the double, ties to even, as a Float32Array stores it.
fn f32_of_d(d: vec2u) -> f32 {
  if (d_special(d)) {
    // A NaN keeps the top of what it carries, quieted.
    let carried = select(0u, 0x400000u | ((d.x & 0xfffffu) << 3u) | (d.y >> 29u), d_nan(d));
    return bitcast<f32>((d.x & 0x80000000u) | 0x7f800000u | carried);
  }
  let x = d_parts(d);
  let sign = select(0u, 0x80000000u, x.neg);
  if (u64_zero(x.m)) { return bitcast<f32>(sign); }
  var biased = x.e + 127;
  if (biased >= 255) { return bitcast<f32>(sign | 0x7f800000u); }
  // Normal floats keep the mantissa's top 24 bits; smaller ones fewer.
  let shift = u32(29 + max(0, 1 - biased));
  if (shift > 54u) { return bitcast<f32>(sign); }
  var q = u64_shr(x.m, shift).y;
  let rest = u64_sub(x.m, u64_shl(vec2u(0u, q), shift));
  let half = u64_shl(vec2u(0u, 1u), shift - 1u);
  if (u64_less(half, rest) || (all(rest == half) && (q & 1u) == 1u)) { q += 1u; }
  if (biased <= 0) { return bitcast<f32>(sign | q); }
  if (q == 0x1000000u) {
    q = 0x800000u;
    biased += 1;
    if (biased >= 255) { return bitcast<f32>(sign | 0x7f800000u); }
  }
  return bitcast<f32>(sign | (u32(biased) << 23u) | (q & 0x7fffffu));
}
`;

/** `value` as four whole f32s (16 bits of its bits each), for a pass's values; `d_of_parts` reads them. */
export function f64Parts(value: number): [number, number, number, number] {
  const words = new Uint32Array(new Float64Array([value]).buffer);
  const hi = words[1];
  const lo = words[0];
  return [hi >>> 16, hi & 0xffff, lo >>> 16, lo & 0xffff];
}

/** A pass's values for the double `value`, as `<name>0`–`<name>3`. */
export function f64Values(name: string, value: number): Record<string, number> {
  const parts = f64Parts(value);
  return Object.fromEntries(parts.map((part, i) => [`${name}${i}`, part]));
}

/** The value names `f64Values` fills, for a pass's `values`. */
export const f64Names = (name: string) =>
  [0, 1, 2, 3].map((i) => `${name}${i}`);

/** WGSL for the double `value` (a `vec2u` of its bits). */
export function wgslDouble(value: number): string {
  const words = new Uint32Array(new Float64Array([value]).buffer);
  return `vec2u(${words[1]}u, ${words[0]}u)`;
}

/**
 * Photoshop's gray of a color in doubles, as JavaScript works out
 * `0.299 * r + 0.587 * g + 0.114 * b` (`adjust/tones.ts`, the filters'
 * `luma`): `gray601_d`; `gray601_f32` that rounded as a `Float32Array`
 * stores it. Goes after `WGSL_F64`.
 */
export const WGSL_GRAY601_D = /* wgsl */ `
fn gray601_d(c: vec3f) -> vec2u {
  let r = d_mul(${wgslDouble(0.299)}, d_of_f32(c.r));
  let g = d_mul(${wgslDouble(0.587)}, d_of_f32(c.g));
  let b = d_mul(${wgslDouble(0.114)}, d_of_f32(c.b));
  return d_add(d_add(r, g), b);
}
fn gray601_f32(c: vec3f) -> f32 { return f32_of_d(gray601_d(c)); }
`;
