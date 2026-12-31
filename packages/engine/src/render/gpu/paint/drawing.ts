import { strokeDabs } from '../../../brush/dabs';
import {
  brushTip,
  dabsBox,
  type Painted,
  paintedStroke,
} from '../../../brush/paint';
import type { BlendMode } from '../../../core/color/blend-modes';
import type { Affine } from '../../../core/place/affine';
import type { BrushBlend, Stroke } from '../../../core/types';
import {
  type Box,
  type Coverage,
  CoverCanvas,
  type Drawing,
  type DrawPaint,
  type DrawSink,
  movedTo,
} from '../../drawing';
import type { Face } from '../../face-pages';
import { blendPictures } from '../blend';
import { boxBlurPicture } from '../blur';
import { layFaces, laysFaces } from '../faces';
import { type GatherPass, runGatherPass } from '../gather';
import {
  closePicture,
  copyInto,
  copyOfPicture,
  floatsOf,
  newPicture,
  type Picture,
  pictureOfBitmap,
  pictureOfFloats,
} from '../picture';
import { mappedPicture } from '../resample';
import { dabsPicture } from './dabs';
import {
  builtInPatternPicture,
  freeformPicture,
  patternPicture,
  planePicture,
} from './paint';

/*
 * Worker only. A drawing layer's things laid on in floats on the GPU
 * (`render/drawing.ts`): each one's coverage (a canvas's alpha) taken up
 * as it is, its paint worked out in floats over the part it covers, and
 * laid over what is drawn so far there, straight color, source-over, as
 * the canvas lays it; nothing rounded to 8 bits. Brush strokes are put on
 * by their blend (`brush/paint.ts`'s `layStroke`, the same rules).
 */

/** Nothing anywhere. */
const CLEAR: GatherPass = {
  name: 'drawing clear',
  inputs: 0,
  values: [],
  code: 'fn pixel(p: vec2i) -> vec4f { return vec4f(0.0); }',
};

/**
 * What is drawn (input 0) with a coverage (input 1, its alpha) painted on
 * the part at `ox`, `oy`, read from (`sx`, `sy`) of the coverage on:
 * `mode` 0 a color (`r` … `a`), 1 the paint in input 2 (the coverage's
 * size), 2 taken away, 3 the coverage's own colors. Straight color,
 * source-over, unclipped.
 */
const LAY: GatherPass = {
  name: 'drawing lay',
  inputs: 3,
  values: ['ox', 'oy', 'sx', 'sy', 'mode', 'r', 'g', 'b', 'a'],
  code: /* wgsl */ `
fn pixel(p: vec2i) -> vec4f {
  let d = load0(p + vec2i(i32(values.ox), i32(values.oy)));
  let q = p + vec2i(i32(values.sx), i32(values.sy));
  let cover = load1(q);
  let mode = u32(values.mode);
  if (mode == 2u) {
    let left = d.a * (1.0 - cover.a);
    if (left <= 0.0) { return vec4f(0.0); }
    return vec4f(d.rgb, left);
  }
  var s = vec4f(values.r, values.g, values.b, values.a);
  if (mode == 1u) { s = load2(q); }
  if (mode == 3u) { s = vec4f(cover.rgb, 1.0); }
  let sa = s.a * cover.a;
  let a = sa + d.a * (1.0 - sa);
  if (a <= 0.0) { return vec4f(0.0); }
  return vec4f((s.rgb * sa + d.rgb * d.a * (1.0 - sa)) / a, a);
}
`,
};

/** A brush stroke's blends, as `STROKE` numbers them. */
const BRUSH_BLENDS: readonly BrushBlend[] = [
  'normal',
  'behind',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
];

/**
 * What is drawn (input 0) with a brush stroke's paint (input 1,
 * premultiplied, read from (`sx`, `sy`) of it on) put on the part at
 * `ox`, `oy` by `blend`, or taking away (`erase`): `layStroke`'s rules,
 * in floats.
 */
const STROKE: GatherPass = {
  name: 'drawing stroke',
  inputs: 2,
  values: ['ox', 'oy', 'sx', 'sy', 'blend', 'erase'],
  code: /* wgsl */ `
fn mixed(cb: f32, cs: f32, mode: u32) -> f32 {
  switch (mode) {
    case 2u: { return cb * cs; }
    case 3u: { return cb + cs - cb * cs; }
    case 4u: {
      return select(1.0 - 2.0 * (1.0 - cb) * (1.0 - cs), 2.0 * cb * cs, cb <= 0.5);
    }
    case 5u: { return min(cb, cs); }
    case 6u: { return max(cb, cs); }
    default: { return cs; }
  }
}
fn pixel(p: vec2i) -> vec4f {
  let d = load0(p + vec2i(i32(values.ox), i32(values.oy)));
  let s = load1(p + vec2i(i32(values.sx), i32(values.sy)));
  let sa = s.a;
  if (sa <= 1e-4) { return d; }
  let ab = d.a;
  if (values.erase > 0.5) {
    let left = ab * (1.0 - min(1.0, sa));
    if (left <= 0.0) { return vec4f(0.0); }
    return vec4f(d.rgb, left);
  }
  let mode = u32(values.blend);
  var out = 0.0;
  var color = vec3f(0.0);
  if (mode == 1u) {
    out = ab + sa * (1.0 - ab);
    color = d.rgb * ab + s.rgb * (1.0 - ab);
  } else {
    out = sa + ab * (1.0 - sa);
    var cs = s.rgb;
    if (mode >= 2u) {
      // W3C: the paint becomes the blend of the two where there is paint under it.
      let straight = s.rgb / sa;
      let blended = vec3f(
        mixed(d.r, straight.r, mode),
        mixed(d.g, straight.g, mode),
        mixed(d.b, straight.b, mode)
      );
      cs = sa * ((1.0 - ab) * straight + ab * blended);
    }
    color = cs + d.rgb * ab * (1.0 - sa);
  }
  if (out <= 0.0) { return d; }
  return vec4f(color / out, out);
}
`,
};

/** A picture `width` × `height`, clear. */
export function clearPicture(
  device: GPUDevice,
  width: number,
  height: number,
): Picture {
  return runGatherPass(device, CLEAR, [], width, height);
}

/**
 * A drawing layer drawn on the GPU: what it draws (`DrawSink`), over a
 * clear `width` × `height` picture; `finish` hands the picture over.
 */
export class GpuDrawing implements DrawSink {
  /** What is drawn so far, the innermost group last. */
  private readonly drawn: Picture[];
  /** Those of them nothing is on yet. */
  private readonly clear = new Set<Picture>();

  /** With `from`, drawing goes on over a copy of it (a paint layer's strokes so far). */
  constructor(
    private readonly device: GPUDevice,
    readonly width: number,
    readonly height: number,
    from?: Picture,
  ) {
    this.drawn = [];
    if (from) this.drawn.push(copyOfPicture(device, from));
    else this.begin();
  }

  /** A clear picture to draw on, over what is drawn so far. */
  private begin() {
    const picture = clearPicture(this.device, this.width, this.height);
    this.drawn.push(picture);
    this.clear.add(picture);
  }

  private get top(): Picture {
    return this.drawn[this.drawn.length - 1];
  }

  /** The coverage taken up, softened by `blur`: its alpha is how much shows. */
  private coverOf(cover: Coverage, blur = 0): Picture {
    const { device } = this;
    const picture = newPicture(device, cover.width, cover.height);
    device.queue.copyExternalImageToTexture(
      { source: cover.canvas, origin: [0, 0] },
      { texture: picture.texture, premultipliedAlpha: false },
      [cover.width, cover.height],
    );
    const soft = boxBlurPicture(device, picture, blur);
    if (soft !== picture) closePicture(device, picture);
    return soft;
  }

  /** The paint over the part `cover` is, or null for a color (in the pass's values). */
  private paintOf(cover: Coverage, paint: DrawPaint): Picture | null {
    const { device } = this;
    if (paint.type === 'color') return null;
    if (paint.type === 'gradient') {
      return planePicture(
        device,
        cover.width,
        cover.height,
        cover.x,
        cover.y,
        paint.plane,
        paint.stops,
      );
    }
    if (paint.type === 'freeform') {
      return freeformPicture(
        device,
        cover.width,
        cover.height,
        cover.x,
        cover.y,
        paint.place,
        paint.sources,
      );
    }
    if (paint.type === 'bent') {
      const { map, least } = paint;
      const flat = pictureOfBitmap(device, paint.picture);
      const bent = mappedPicture(
        device,
        flat,
        movedTo(map, cover),
        { width: cover.width, height: cover.height },
        least,
      );
      closePicture(device, flat);
      return bent;
    }
    const { a, b, c, d, e, f } = paint.place;
    // Read from the part's own corner on.
    const place = {
      a,
      b,
      c,
      d,
      e: e + a * cover.x + c * cover.y,
      f: f + b * cover.x + d * cover.y,
    };
    const { width, height } = cover;
    if (paint.type === 'built-in') {
      return builtInPatternPicture(device, paint.tile, place, width, height);
    }
    const tile = pictureOfBitmap(device, paint.tile);
    const out = patternPicture(device, tile, place, width, height);
    closePicture(device, tile);
    return out;
  }

  /**
   * The part of the picture `box` (which may reach past its edges) is on,
   * worked out by `pass` from what is drawn there and `inputs` (each
   * `box`'s size), put back in place.
   */
  private lay(
    box: Box,
    pass: GatherPass,
    inputs: Picture[],
    values: Record<string, number>,
  ) {
    const { device } = this;
    const x0 = Math.max(0, box.x);
    const y0 = Math.max(0, box.y);
    const x1 = Math.min(this.width, box.x + box.width);
    const y1 = Math.min(this.height, box.y + box.height);
    if (x1 <= x0 || y1 <= y0) return;
    const part = runGatherPass(
      device,
      pass,
      [this.top, ...inputs],
      x1 - x0,
      y1 - y0,
      { ox: x0, oy: y0, sx: x0 - box.x, sy: y0 - box.y, ...values },
    );
    copyInto(device, part, this.top, x0, y0);
    this.clear.delete(this.top);
    closePicture(device, part);
  }

  paint(cover: Coverage, paint: DrawPaint, blur = 0) {
    const { device } = this;
    const shape = this.coverOf(cover, blur);
    const painted = this.paintOf(cover, paint);
    const [r, g, b, a] = paint.type === 'color' ? paint.rgba : [0, 0, 0, 0];
    this.lay(cover, LAY, [shape, painted ?? shape], {
      mode: painted ? 1 : 0,
      r,
      g,
      b,
      a,
    });
    closePicture(device, shape);
    if (painted) closePicture(device, painted);
  }

  faces(faces: readonly Face[], transform: Affine) {
    const { device, top } = this;
    if (!laysFaces(device)) return false;
    layFaces(device, top, this.clear.delete(top), faces, transform);
    return true;
  }

  erase(cover: Coverage, blur = 0) {
    const shape = this.coverOf(cover, blur);
    this.lay(cover, LAY, [shape, shape], { mode: 2, r: 0, g: 0, b: 0, a: 0 });
    closePicture(this.device, shape);
  }

  picture(cover: Coverage) {
    const shape = this.coverOf(cover);
    this.lay(cover, LAY, [shape, shape], { mode: 3, r: 0, g: 0, b: 0, a: 0 });
    closePicture(this.device, shape);
  }

  painted(painted: Painted, blend: BrushBlend, erase: boolean) {
    const { device } = this;
    const paint = pictureOfFloats(
      device,
      painted.width,
      painted.height,
      painted.data,
    );
    this.layPainted(paint, painted, blend, erase);
    closePicture(device, paint);
  }

  /**
   * A stroke's paint already on the GPU (premultiplied, the part `box` of
   * the picture) put on by `blend`, or taking away.
   */
  layPainted(paint: Picture, box: Box, blend: BrushBlend, erase: boolean) {
    this.lay(box, STROKE, [paint], {
      blend: Math.max(0, BRUSH_BLENDS.indexOf(blend)),
      erase: erase ? 1 : 0,
    });
  }

  stroke(stroke: Stroke, seed: number) {
    const { device, width, height } = this;
    const brush = stroke.brush ?? {};
    const blend = brush.blend ?? 'normal';
    const tip = brushTip(brush, stroke);
    const dabs = strokeDabs(stroke, width, height, seed);
    const box = dabsBox(dabs, width, height, tip.tip !== null);
    if (!box) return;
    const paint = dabsPicture(
      device,
      dabs,
      box,
      tip,
      (brush.opacity ?? 100) / 100,
    );
    if (!paint) {
      // Too many dabs to sort on the GPU: stamped on the CPU, as exactly.
      const painted = paintedStroke(stroke, width, height, seed);
      if (painted) this.painted(painted, blend, stroke.erase);
      return;
    }
    this.layPainted(paint, box, blend, stroke.erase);
    closePicture(device, paint);
  }

  read(box: Box): Promise<Float32Array> {
    return floatsOf(this.device, this.top, box);
  }

  write(box: Box, pixels: Float32Array) {
    const { device } = this;
    const part = pictureOfFloats(device, box.width, box.height, pixels);
    copyInto(device, part, this.top, box.x, box.y);
    this.clear.delete(this.top);
    closePicture(device, part);
  }

  mapped(
    width: number,
    height: number,
    draw: Drawing,
    map: (s: number, t: number) => [number, number],
    least: number,
  ) {
    const { device } = this;
    const flat = drawnPicture(device, width, height, draw);
    const bent = mappedPicture(
      device,
      flat,
      map,
      { width: this.width, height: this.height },
      least,
    );
    closePicture(device, flat);
    const under = this.drawn.pop() as Picture;
    const shown = blendPictures(device, under, bent, 100, 'source-over', true);
    if (shown !== under) closePicture(device, under);
    if (shown !== bent) closePicture(device, bent);
    this.drawn.push(shown);
  }

  group(opacity: number, blend: BlendMode, draw: () => void) {
    const { device } = this;
    this.begin();
    try {
      draw();
    } finally {
      const own = this.drawn.pop() as Picture;
      const under = this.drawn.pop() as Picture;
      const shown = blendPictures(
        device,
        under,
        own,
        opacity * 100,
        blend,
        true,
      );
      if (shown !== under) closePicture(device, under);
      if (shown !== own) closePicture(device, own);
      this.drawn.push(shown);
    }
  }

  /** Lets everything drawn go: the drawing failed. */
  discard() {
    for (const picture of this.drawn.splice(0)) {
      closePicture(this.device, picture);
    }
  }

  /** What is drawn, handed over: the drawing is done with. */
  finish(): Picture {
    if (this.drawn.length !== 1) throw new Error('A group is still open.');
    return this.top;
  }
}

/**
 * What `draw` draws (to a sink, its coverage on a canvas it is given) on
 * the GPU: a new clear `width` × `height` picture with it on.
 */
export function drawnPicture(
  device: GPUDevice,
  width: number,
  height: number,
  draw: Drawing,
): Picture {
  const sink = new GpuDrawing(device, width, height);
  try {
    draw(sink, new CoverCanvas(width, height));
  } catch (error) {
    sink.discard();
    throw error;
  }
  return sink.finish();
}
