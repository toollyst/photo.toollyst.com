// biome-ignore-all lint: a timing page, gone once its values are read
/*
 * E-22 on a Mac's GPU (docs/build/items/E-22.md, criteria 2, 8 and 11), by
 * the engine's own functions: a 3D object's faces drawn many to a page
 * against each drawn alone, the coverage and the picture; how long it
 * takes and what it holds. Bundled and run by `run.mjs`.
 */
import type { Affine } from '../../packages/engine/src/core/affine';
import { HAIR } from '../../packages/engine/src/core/cell-pages';
import { getLayerSpec } from '../../packages/engine/src/layers';
import { layerSchema } from '../../packages/engine/src/layers/define';
import {
  drawMarks,
  placeTransform,
} from '../../packages/engine/src/layers/paint-ops';
import { pathDrawing } from '../../packages/engine/src/layers/path/gpu';
import { pathVector } from '../../packages/engine/src/layers/path/vector';
import { shapeDrawing } from '../../packages/engine/src/layers/shape/gpu';
import { shapeVector } from '../../packages/engine/src/layers/shape/vector';
import {
  benchProps,
  gpuContext,
  gpuLayer,
} from '../../packages/engine/src/render/bench';
import { meterDevice } from '../../packages/engine/src/render/bench-memory';
import { HEAVY_SETTINGS } from '../../packages/engine/src/render/bench-performance';
import {
  benchArtOf,
  pictureOf,
} from '../../packages/engine/src/render/bench-pictures';
import { watchSubmits } from '../../packages/engine/src/render/bench-submits';
import { CoverCanvas, clipped } from '../../packages/engine/src/render/drawing';
import {
  drawFacePages,
  type FacePage,
  pageFaces,
} from '../../packages/engine/src/render/face-pages';
import { gpuDevice } from '../../packages/engine/src/render/gpu/device';
import { drawnPicture } from '../../packages/engine/src/render/gpu/drawing';
import { forgetKeptDrawings } from '../../packages/engine/src/render/gpu/kept-drawings';
import { builtInPatternPicture } from '../../packages/engine/src/render/gpu/paint';
import {
  closePicture,
  emptyPool,
  floatsOf,
  levelsOf,
  pictureOfBitmap,
} from '../../packages/engine/src/render/gpu/picture';
import { workingBytes } from '../../packages/engine/src/render/memory-budget';
import { normalizeProps } from '../../packages/engine/src/schema';
import { patternPlace } from '../../packages/engine/src/style/paint';

const now = () => performance.now();
const tenth = (v: number) => Math.round(v * 10) / 10;
/** Nothing hidden, every face's box whole. */
const WHOLE = { tile: 1e6, join: 1e12 };

/** A 3D row of the bench by name: its layer's values. */
function rowOf(name: string) {
  const row = HEAVY_SETTINGS.find((each) => each.name === `3D ${name}`)!;
  const props: any = normalizeProps(layerSchema(getLayerSpec(row.kind)!), {
    ...benchProps(row.kind),
    ...row.given,
  });
  return { kind: row.kind, props };
}
const drawingOf = (name: string, w: number, h: number) => {
  const { kind, props } = rowOf(name);
  const image = { width: w, height: h };
  const art = { art: (id: string) => benchArtOf(id, image) };
  return kind === 'path'
    ? pathDrawing(image, props, art)
    : shapeDrawing(image, props, art);
};

async function info() {
  const device = await gpuDevice();
  return { ua: navigator.userAgent, features: [...device.features].sort() };
}

/** What `draw` draws, each face alone or as the engine does. */
const picture = (
  device: any,
  w: number,
  h: number,
  draw: any,
  alone: boolean,
) =>
  drawnPicture(device, w, h, (sink: any, cover) => {
    if (alone) sink.faces = () => false;
    draw(sink, cover);
  });

/** Criteria 2 ① and 11: the pictures of the two ways, how many pixels differ and by how much, and both as PNGs. */
async function pictures(name: string, w: number, h: number) {
  const device = await gpuDevice();
  const draw = await drawingOf(name, w, h);
  const both: any[] = [];
  const png: string[] = [];
  const took: number[] = [];
  for (const alone of [true, false]) {
    const s = now();
    const p = picture(device, w, h, draw, alone);
    await device.queue.onSubmittedWorkDone();
    took.push(tenth(now() - s));
    both.push(await floatsOf(device, p));
    const canvas = new OffscreenCanvas(w, h);
    const levels = await levelsOf(device, p);
    canvas.getContext('2d')!.putImageData(new ImageData(levels, w, h), 0, 0);
    const bytes = new Uint8Array(
      await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer(),
    );
    let text = '';
    for (let i = 0; i < bytes.length; i += 8192)
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    png.push(btoa(text));
    closePicture(device, p);
  }
  const [a, b] = both;
  let differ = 0;
  let past = 0;
  let most = 0;
  let at = [0, 0];
  for (let i = 0; i < a.length; i += 4) {
    let e = Math.abs(a[i + 3] - b[i + 3]);
    for (let k = 0; k < 3; k++)
      e = Math.max(e, Math.abs(a[i + k] * a[i + 3] - b[i + k] * b[i + 3]));
    e *= 255;
    if (e > 1e-3) differ++;
    if (e > 255 / 4096) past++;
    if (e > most) {
      most = e;
      at = [(i / 4) % w, Math.floor(i / 4 / w)];
    }
  }
  return { name, w, took, differ, past, most: tenth(most), at, png };
}

/** A row as it was, each face alone, once at full size: what the record of the first run (51640880814) has not. */
async function before(name: string, w: number, h: number) {
  const device = await gpuDevice();
  const draw = await drawingOf(name, w, h);
  const s = now();
  const p = picture(device, w, h, draw, true);
  await device.queue.onSubmittedWorkDone();
  const took = tenth(now() - s);
  closePicture(device, p);
  return { name, w, 'each face alone, ms': took };
}

/** A face's loops in the picture's pixels. */
const pixelsOf = (loops: any, [a, b, c, d, e, f]: Affine) =>
  loops.map((loop: any) =>
    loop.map(({ x, y }: any) => [a * x + c * y + e, b * x + d * y + f]),
  );
/** How much of the pixel (x, y) a face covers: its fill (even-odd), or the hair a quarter pixel either side of its outline; 64 × 64 places in it asked. */
function areaIn(loops: number[][][], hair: boolean, x: number, y: number) {
  const N = 64;
  let hits = 0;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const px = x + (i + 0.5) / N;
      const py = y + (j + 0.5) / N;
      let inside = false;
      let near = Infinity;
      for (const loop of loops)
        for (let k = 0; k < loop.length; k++) {
          const [ax, ay] = loop[k];
          const [bx, by] = loop[(k + 1) % loop.length];
          if (hair) {
            const dx = bx - ax;
            const dy = by - ay;
            const long = dx * dx + dy * dy;
            const t = long
              ? Math.min(
                  1,
                  Math.max(0, ((px - ax) * dx + (py - ay) * dy) / long),
                )
              : 0;
            near = Math.min(
              near,
              (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2,
            );
          } else if (ay <= py !== by <= py)
            if (px < ax + ((py - ay) * (bx - ax)) / (by - ay)) inside = !inside;
        }
      if (hair ? near <= 0.0625 : inside) hits++;
    }
  return hits / (N * N);
}

const S = 4096;
/** Reads a texture's alpha back. */
async function alphaOf(device: any, texture: any, layer: number) {
  const b = device.createBuffer({ size: S * S * 4, usage: 1 | 8 });
  const e = device.createCommandEncoder();
  e.copyTextureToBuffer(
    { texture, origin: [0, 0, layer] },
    { buffer: b, bytesPerRow: S * 4 },
    [S, S],
  );
  device.queue.submit([e.finish()]);
  await b.mapAsync(1);
  const d = new Uint8Array(b.getMappedRange());
  const a = new Uint8Array(S * S);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  b.destroy();
  return a;
}
type Put = { layer: number; at: number[]; box: number[] };
/** Covers put side by side on layers of a texture. */
class Shelves {
  x = 0;
  y = 0;
  high = 0;
  layer = 0;
  put(w: number, h: number) {
    if (this.x + w > S) {
      this.x = 0;
      this.y += this.high;
      this.high = 0;
    }
    if (this.y + h > S) {
      this.layer++;
      this.x = this.y = this.high = 0;
    }
    const at = [this.x, this.y];
    this.x += w;
    this.high = Math.max(this.high, h);
    return { layer: this.layer, at };
  }
}

/**
 * Criterion 2 ②: every cover of a 3D row (as many of its faces, evenly, as
 * `most` layers hold) drawn alone by the engine and on the engine's pages,
 * nothing hidden: the pixels that differ, and how far each is from the true
 * area of the face in that pixel, both ways.
 */
async function splits(name: string, w: number, h: number, most: number) {
  const device: any = await gpuDevice();
  const { kind, props } = rowOf(name);
  const image = { width: w, height: h };
  const { marks: all }: any = (kind === 'path' ? pathVector : shapeVector).draw(
    props,
    image,
  );
  const t = placeTransform(props.placement, image);
  const measure = (marks: any[]) => {
    const shelves = new Shelves();
    drawMarks(
      {
        faces: () => false,
        paint: (c: any) => shelves.put(c.width, c.height),
      } as any,
      new CoverBoxes(w, h),
      marks,
      t,
    );
    return shelves.layer + 1;
  };
  let stride = 1;
  let marks = all;
  while (measure(marks) > most) {
    stride++;
    marks = all.filter((_: any, i: number) => i % stride === 0);
  }
  const layers = measure(marks);
  const to = device.createTexture({
    size: [S, S, layers],
    format: 'rgba8unorm',
    usage: 1 | 2 | 4 | 16,
  });
  // Alone, as the engine draws and takes them up; which mark each is of told by its trace.
  const alone = new Map<string, Put>();
  const shelves = new Shelves();
  marks.forEach((mark: any, face: number) => {
    let hair = 0;
    drawMarks(
      {
        faces: () => false,
        paint(c: any) {
          const { layer, at } = shelves.put(c.width, c.height);
          alone.set(`${face} ${hair}`, {
            layer,
            at,
            box: [c.x, c.y, c.width, c.height],
          });
          device.queue.copyExternalImageToTexture(
            { source: c.canvas, origin: [0, 0] },
            {
              texture: to,
              origin: [at[0], at[1], layer],
              premultipliedAlpha: false,
            },
            [c.width, c.height],
          );
          hair = 1;
        },
      } as any,
      covers(w, h),
      [mark],
      t,
    );
  });
  const ref: Uint8Array[] = [];
  for (let k = 0; k < layers; k++) ref.push(await alphaOf(device, to, k));
  to.destroy();
  const faces = marks.map(({ face, fill, stroke }: any) => ({
    loops: face,
    color: fill.color,
    hair: stroke.width,
  }));
  const kept: { page: any; drawn: FacePage }[] = [];
  pageFaces(WHOLE);
  drawFacePages(faces, t, image, (drawn) => {
    // Each page kept as a texture of its own, read after.
    const own = device.createTexture({
      size: [S, S],
      format: 'rgba8unorm',
      usage: 1 | 2 | 4 | 16,
    });
    device.queue.copyExternalImageToTexture(
      { source: drawn.canvas },
      { texture: own, premultipliedAlpha: true },
      [drawn.width, drawn.height],
    );
    kept.push({ page: own, drawn: { ...drawn } });
  });
  pageFaces(null);
  const out: any = {
    name,
    w,
    faces: all.length,
    looked: marks.length,
    layers,
    pages: kept.length,
  };
  const seen = {
    partly: 0,
    split: 0,
    alone: 0,
    paged: 0,
    outside: 0,
    by: {} as any,
  };
  for (const { page: own, drawn } of kept) {
    const got = await alphaOf(device, own, 0);
    own.destroy();
    for (let cell = drawn.from; cell < drawn.to; cell++) {
      const [x, y, cw, ch, ax, ay, face, kindOf] = drawn.cells.slice(
        cell * 8,
        cell * 8 + 8,
      );
      const hair = kindOf & HAIR ? 1 : 0;
      const mine = alone.get(`${face} ${hair}`);
      let loops: any = null;
      for (let j = 0; j < ch; j++)
        for (let i = 0; i < cw; i++) {
          const v = got[(ay + j) * S + ax + i];
          let r = 0;
          if (mine) {
            const mx = x + i - mine.box[0];
            const my = y + j - mine.box[1];
            if (mx >= 0 && my >= 0 && mx < mine.box[2] && my < mine.box[3])
              r = ref[mine.layer][(mine.at[1] + my) * S + mine.at[0] + mx];
          }
          if (r && r < 255) seen.partly++;
          if (r === v) continue;
          loops ??= pixelsOf(faces[face].loops, t);
          const area = areaIn(loops, hair === 1, x + i, y + j) * 255;
          seen.split++;
          seen.alone += Math.abs(r - area);
          seen.paged += Math.abs(v - area);
          seen.by[Math.abs(r - v)] = (seen.by[Math.abs(r - v)] ?? 0) + 1;
        }
    }
  }
  return { ...out, ...seen };
}
/** One canvas for every cover of a run, as the engine keeps one. */
let last: CoverCanvas | null = null;
const covers = (w: number, h: number) => {
  if (!last || last.width !== w || last.height !== h)
    last = new CoverCanvas(w, h);
  return last;
};
/** The boxes covers are drawn in, nothing drawn. */
class CoverBoxes extends CoverCanvas {
  override draw(box: any) {
    const part = clipped(box, this.width, this.height);
    return part ? ({ canvas: null, ...part } as any) : null;
  }
}

/** How long the engine takes, and what it holds besides the picture it gives (criterion 8). */
async function held(name: string, w: number, h: number, runs: number) {
  const device = await gpuDevice();
  const rows: any[] = [];
  let pages = 0;
  let px = 0;
  let cells = 0;
  let most = 0;
  for (let run = 0; run < runs; run++) {
    const s = now();
    const draw = await drawingOf(name, w, h);
    const faces = now() - s;
    pages = px = cells = 0;
    const p = picture(device, w, h, draw, false);
    const said = now() - s;
    await device.queue.onSubmittedWorkDone();
    rows.push({
      faces: tenth(faces),
      said: tenth(said),
      all: tenth(now() - s),
    });
    closePicture(device, p);
  }
  const draw = await drawingOf(name, w, h);
  const s = now();
  draw(
    {
      faces(faces: any, t: any) {
        drawFacePages(faces, t, { width: w, height: h }, (drawn) => {
          pages++;
          for (let c = drawn.from; c < drawn.to; c++) {
            cells++;
            px += drawn.cells[c * 8 + 2] * drawn.cells[c * 8 + 3];
          }
          most = Math.max(most, drawn.canvas.width * drawn.canvas.height * 4);
        });
        return true;
      },
      picture() {},
      paint() {},
    } as any,
    new CoverCanvas(w, h),
  );
  const drawn = tenth(now() - s);
  emptyPool();
  await device.queue.onSubmittedWorkDone();
  const meter = meterDevice(device);
  const p = picture(device, w, h, draw, false);
  await device.queue.onSubmittedWorkDone();
  const { peakBytes } = meter.read();
  meter.stop();
  closePicture(device, p);
  emptyPool();
  const MB = (bytes: number) => Math.round(bytes / 1e6);
  return {
    name,
    w,
    rows,
    pages,
    cells,
    MP: Math.round(px / 1e6),
    drawnOnly: drawn,
    'besides its picture, MB': MB(peakBytes - w * h * 16 + most),
    'told after': workingBytes(),
  };
}

/** The engine's time by the side of the tiles hidden faces are found by, and by what a box of its own is taken to cost. */
async function grid(name: string, w: number, h: number, runs: number) {
  const device = await gpuDevice();
  const out: any = {};
  const ways = [32, 16].flatMap((tile) =>
    [4096, 8192, 2048].map((join) => ({ tile, join })),
  );
  const draw = await drawingOf(name, w, h);
  const once = async () => {
    const s = now();
    const p = picture(device, w, h, draw, false);
    const said = now() - s;
    await device.queue.onSubmittedWorkDone();
    closePicture(device, p);
    return [Math.round(said), Math.round(now() - s)];
  };
  await once();
  // By turns, so a slow moment is no one's alone.
  for (let run = 0; run < runs; run++) {
    for (const way of ways) {
      pageFaces(way);
      (out[`${way.tile} ${way.join}`] ??= []).push(await once());
    }
  }
  pageFaces(null);
  for (const key of Object.keys(out)) {
    const middle = (k: number) =>
      out[key]
        .map((each: number[]) => each[k])
        .sort((a: number, b: number) => a - b)[runs >> 1];
    out[key] =
      `said ${middle(0)}, all ${middle(1)} (${out[key].map((each: number[]) => each[1]).join(' ')})`;
  }
  return { name, w, ...out };
}

/**
 * The largest canvas a row takes up (`copyExternalImageToTexture`), taken up
 * again on its own, the GPU done with everything else (criterion 7: no
 * submit's time says it): a pixel of it drawn anew each time, as the engine
 * draws a canvas anew between two copies. And how many copies the row makes.
 */
async function copies(name: string, w: number, h: number, runs: number) {
  const device = await gpuDevice();
  const queue: any = device.queue;
  const row = HEAVY_SETTINGS.find((each) => each.name === name);
  const kind = row?.kind ?? name;
  const image = { width: w, height: h };
  const input = pictureOfBitmap(device, pictureOf(w, h));
  const own = async () => {
    forgetKeptDrawings();
    if (row?.kind === 'style' || (row as any)?.work) return null;
    const layer = gpuLayer(kind, { ...benchProps(kind), ...row?.given })!;
    return layer(input, gpuContext(device, null, 1, image));
  };
  const up = queue.copyExternalImageToTexture;
  let kept: any = null;
  let count = 0;
  let pixels = 0;
  queue.copyExternalImageToTexture = (from: any, to: any, size: any) => {
    const [cw, ch] = size;
    count++;
    pixels += cw * ch;
    if (!kept || cw * ch > kept.w * kept.h) {
      if (kept) kept.canvas.width = 0;
      const canvas = new OffscreenCanvas(cw, ch);
      const [x, y] = from.origin ?? [0, 0];
      canvas.getContext('2d')!.drawImage(from.source, -x, -y);
      kept = {
        canvas,
        w: cw,
        h: ch,
        format: to.texture.format,
        premultipliedAlpha: !!to.premultipliedAlpha,
      };
    }
    return up.call(queue, from, to, size);
  };
  const made = await own();
  queue.copyExternalImageToTexture = up;
  if (made) closePicture(device, made);
  await queue.onSubmittedWorkDone();
  if (!kept) return { name, w, copies: count };
  const texture = device.createTexture({
    size: [kept.w, kept.h],
    format: kept.format,
    usage: 2 | 4 | 16,
  });
  const context = kept.canvas.getContext('2d');
  const alone: number[] = [];
  const said: number[] = [];
  for (let run = 0; run < runs; run++) {
    context.fillRect(run, 0, 1, 1);
    await queue.onSubmittedWorkDone();
    const s = now();
    up.call(
      queue,
      { source: kept.canvas },
      { texture, premultipliedAlpha: kept.premultipliedAlpha },
      [kept.w, kept.h],
    );
    said.push(tenth(now() - s));
    await queue.onSubmittedWorkDone();
    alone.push(tenth(now() - s));
  }
  texture.destroy();
  const { canvas: _, ...of } = kept;
  const median = [...alone].sort((a, b) => a - b)[runs >> 1];
  return {
    name,
    w,
    copies: count,
    'MP in all': Math.round(pixels / 1e6),
    largest: of,
    median,
    alone,
    said,
  };
}

/*
 * How a page's faces are drawn, tried here before the engine: its corners
 * worked out by the page to the nearest 1/256 px, the grid a GPU puts them
 * on (`fill`), or as numbers from the cell's corner (`hair`); fills or
 * hairs alone (`only`). None: as the engine draws.
 */
type Way = { side?: number; fill?: 'grid'; hair?: 'near'; only?: 'fill' | 'hair' };
let trying: Way | null = null;
{
  const proto: any = OffscreenCanvasRenderingContext2D.prototype;
  const real: any = {};
  for (const name of [
    'setTransform',
    'beginPath',
    'moveTo',
    'lineTo',
    'closePath',
    'fill',
    'stroke',
  ])
    real[name] = proto[name];
  proto.setTransform = function (...m: any[]) {
    this.placed = m;
    return real.setTransform.apply(this, m);
  };
  proto.beginPath = function () {
    this.said = trying ? [] : null;
    return real.beginPath.call(this);
  };
  proto.moveTo = function (x: number, y: number) {
    if (this.said) this.said.push([x, y, 1]);
    else real.moveTo.call(this, x, y);
  };
  proto.lineTo = function (x: number, y: number) {
    if (this.said) this.said.push([x, y, 0]);
    else real.lineTo.call(this, x, y);
  };
  proto.closePath = function () {
    if (this.said) this.said.push(null);
    else real.closePath.call(this);
  };
  const again = (c: any, at: (x: number, y: number) => [number, number]) => {
    for (const each of c.said) {
      if (!each) real.closePath.call(c);
      else {
        const [x, y] = at(each[0], each[1]);
        real[each[2] ? 'moveTo' : 'lineTo'].call(c, x, y);
      }
    }
  };
  const grid = (v: number) => Math.round(v * 256) / 256;
  proto.fill = function (...how: any[]) {
    if (trying?.only === 'hair') return;
    if (this.said) {
      const [a, b, c, d, e, f] = this.placed;
      if (trying?.fill === 'grid' && how[0] === 'evenodd') {
        real.setTransform.call(this, 1, 0, 0, 1, 0, 0);
        again(this, (x, y) => [
          grid(a * x + c * y + e),
          grid(b * x + d * y + f),
        ]);
      } else again(this, (x, y) => [x, y]);
    }
    return real.fill.apply(this, how);
  };
  proto.stroke = function (...how: any[]) {
    if (trying?.only === 'fill') return;
    if (this.said) {
      const [a, b, c, d, e, f] = this.placed;
      if (trying?.hair === 'near') {
        let [x0, y0] = [Infinity, Infinity];
        for (const each of this.said)
          if (each) {
            x0 = Math.min(x0, a * each[0] + c * each[1]);
            y0 = Math.min(y0, b * each[0] + d * each[1]);
          }
        const [ox, oy] = [Math.floor(x0 + e), Math.floor(y0 + f)];
        real.setTransform.call(this, 1, 0, 0, 1, ox, oy);
        again(this, (x, y) => [
          a * x + c * y + (e - ox),
          b * x + d * y + (f - oy),
        ]);
        this.lineWidth *= Math.sqrt(Math.abs(a * d - b * c));
      } else again(this, (x, y) => [x, y]);
    }
    return real.stroke.apply(this, how);
  };
}

/** Criterion 2 ① by how a page is drawn: the faces alone once, then on pages each way; with fills or hairs alone, each against its own. */
async function layouts(name: string, w: number, h: number) {
  const device = await gpuDevice();
  const draw = await drawingOf(name, w, h);
  const drawn = async (alone: boolean, way: Way | null) => {
    trying = way;
    pageFaces(way?.side ? { side: way.side } : null);
    const p = picture(device, w, h, draw, alone);
    trying = null;
    pageFaces(null);
    const floats = await floatsOf(device, p);
    closePicture(device, p);
    return floats;
  };
  const out: Record<string, number[]> = {};
  const sides = [4096, 4080, 3072, 2048, 2032, 1024];
  const ways: Way[] = [
    ...sides.map((side) => ({ side })),
    ...sides.map((side): Way => ({ side, fill: 'grid' })),
    ...[4096, 2048].map((side): Way => ({ side, hair: 'near' })),
    ...[4096, 2048].map((side): Way => ({ side, fill: 'grid', hair: 'near' })),
  ];
  for (const only of [undefined, 'fill', 'hair'] as const) {
    const a = await drawn(true, only ? { only } : null);
    for (const way of ways) {
      if (only === 'fill' && way.hair) continue;
      if (only === 'hair' && way.fill) continue;
      const b = await drawn(false, only ? { ...way, only } : way);
      let differ = 0;
      let most = 0;
      for (let i = 0; i < a.length; i += 4) {
        let e = Math.abs(a[i + 3] - b[i + 3]);
        for (let k = 0; k < 3; k++)
          e = Math.max(e, Math.abs(a[i + k] * a[i + 3] - b[i + k] * b[i + 3]));
        e *= 255;
        if (e > 1e-3) differ++;
        most = Math.max(most, e);
      }
      out[JSON.stringify({ ...way, only })] = [differ, tenth(most)];
    }
  }
  return { name, w, ...out };
}

/** The engine's time by a page's side, by turns. */
async function sides(name: string, w: number, h: number, runs: number) {
  const device = await gpuDevice();
  const draw = await drawingOf(name, w, h);
  const out: Record<string, number[]> = {};
  const once = async () => {
    const s = now();
    const p = picture(device, w, h, draw, false);
    await device.queue.onSubmittedWorkDone();
    closePicture(device, p);
    return Math.round(now() - s);
  };
  await once();
  for (let run = 0; run < runs; run++)
    for (const side of [4096, 3072, 2048]) {
      pageFaces({ side });
      (out[side] ??= []).push(await once());
    }
  pageFaces(null);
  const middle = (all: number[]) => [...all].sort((a, b) => a - b)[runs >> 1];
  return {
    name,
    w,
    ...Object.fromEntries(
      Object.entries(out).map(([side, all]) => [
        side,
        `${middle(all)} (${all.join(' ')})`,
      ]),
    ),
  };
}

/**
 * A row's submits each alone, as `performance-asks` times them, and with
 * each how late the page's own clock was meanwhile: a page busy (a
 * collection of what it threw away) hears late that the GPU is done.
 */
async function asksOf(name: string, w: number, h: number, runs: number) {
  const device = await gpuDevice();
  const image = { width: w, height: h };
  const row = HEAVY_SETTINGS.find((each) => each.name === name);
  const kind = row?.kind ?? name;
  const layer = gpuLayer(kind, { ...benchProps(kind), ...row?.given })!;
  const input = pictureOfBitmap(device, pictureOf(w, h));
  const context = gpuContext(device, null, 1, image);
  const out: any[] = [];
  let made = await layer(input, context);
  closePicture(device, made);
  for (let run = 0; run < runs; run++) {
    forgetKeptDrawings();
    let late = 0;
    let at = now();
    const beats: [number, number][] = [];
    const { port1, port2 } = new MessageChannel();
    let going = true;
    port1.onmessage = () => {
      const t = now();
      if (t - at > 8) beats.push([tenth(at), tenth(t - at)]);
      late = Math.max(late, t - at);
      at = t;
      if (going) port2.postMessage(0);
    };
    const watch = watchSubmits(device, true);
    made = await layer(input, context);
    at = now();
    port2.postMessage(0);
    const began = now();
    await watch.stop();
    going = false;
    closePicture(device, made);
    const holds = watch.holds().map((hold, i) => ({ i, ...hold }));
    holds.sort((a, b) => b.ms - a.ms);
    out.push({
      submits: holds.length,
      longest: holds.slice(0, 4).map(({ i, ms, of }) => `${i} ${of} ${ms}`),
      took: tenth(now() - began),
      late: beats
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([from, ms]) => `${tenth(from - began)}+${ms}`),
    });
  }
  return { name, w, runs: out };
}

/** The same for a built-in pattern's largest repeat. */
async function patterned(w: number, h: number) {
  const device = await gpuDevice();
  const side = Math.min(w, h);
  emptyPool();
  await device.queue.onSubmittedWorkDone();
  const meter = meterDevice(device);
  const s = now();
  const p = builtInPatternPicture(
    device,
    { name: 'waves', side, color: '#102030', background: '#ffffff' },
    patternPlace(side, 0, { x: 0, y: 0 }, side),
    w,
    h,
  );
  const said = tenth(now() - s);
  await device.queue.onSubmittedWorkDone();
  const all = tenth(now() - s);
  const { peakBytes } = meter.read();
  meter.stop();
  closePicture(device, p);
  emptyPool();
  return {
    w,
    said,
    all,
    'besides its picture, MB': Math.round(
      (peakBytes - w * h * 16 + side * side) / 1e6,
    ),
  };
}
Object.assign(globalThis, {
  info,
  pictures,
  before,
  splits,
  held,
  grid,
  asksOf,
  copies,
  layouts,
  sides,
  patterned,
});
