// biome-ignore-all lint: a timing page, gone once its values are read
/*
 * E-22's questions for a Mac's GPU, asked of the engine's own functions
 * (docs/build/items/E-22.md, 2): where the time of a 3D goes as it is laid
 * today, whether its faces drawn many to a canvas cover the same pixels as
 * one by one, on a GPU canvas and on a CPU one, how long that way takes, and
 * what the device can do. Bundled and run by `run.mjs`.
 */
import {
  drawMarks,
  placeTransform,
} from '../../packages/engine/src/layers/paint-ops';
import { path } from '../../packages/engine/src/layers/path/spec';
import { pathVector } from '../../packages/engine/src/layers/path/vector';
import { shape } from '../../packages/engine/src/layers/shape/spec';
import { shapeVector } from '../../packages/engine/src/layers/shape/vector';
import { CoverCanvas, clipped } from '../../packages/engine/src/render/drawing';
import { gpuDevice } from '../../packages/engine/src/render/gpu/device';
import { drawnPicture } from '../../packages/engine/src/render/gpu/drawing';
import {
  closePicture,
  newPicture,
} from '../../packages/engine/src/render/gpu/picture';
import { normalizeProps } from '../../packages/engine/src/schema';

const now = () => performance.now();
const ms = (v: number) => Math.round(v * 10) / 10;
const CASES: Record<string, [any, any, any]> = {
  'ellipse revolve': [
    shape,
    shapeVector,
    { shape: 'ellipse', threeD: 'revolve' },
  ],
  'star 50 revolve': [
    shape,
    shapeVector,
    { shape: 'star', points: 50, threeD: 'revolve' },
  ],
  'ellipse bevel twist': [
    shape,
    shapeVector,
    {
      shape: 'ellipse',
      threeD: 'extrude',
      threeDTwist: 360,
      threeDBevel: 'round',
      threeDBevelBoth: true,
    },
  ],
  'leaf revolve': [path, pathVector, { threeD: 'revolve' }],
  '1000 revolve': [
    shape,
    shapeVector,
    { shape: 'polygon', points: 1000, threeD: 'revolve' },
  ],
};
function marksOf(name: string, w: number, h: number) {
  const [spec, vector, given] = CASES[name];
  const props: any = normalizeProps(spec.props, given);
  const image = { width: w, height: h };
  const s = now();
  const marks: any[] = vector.draw(
    props,
    image,
    undefined,
    undefined as any,
  ).marks;
  return {
    marks,
    t: placeTransform(props.placement, image) as any,
    faces: now() - s,
  };
}
const canvasOf = (w: number, h: number, cpu: boolean): any =>
  new OffscreenCanvas(w, h).getContext(
    '2d',
    cpu ? { willReadFrequently: true } : undefined,
  );
const RGBA8 = { format: 'rgba8unorm' as const, usage: 1 | 2 | 4 | 16 };

type Cell = {
  m: any;
  kind: 0 | 1;
  bx: number;
  by: number;
  bw: number;
  bh: number;
  ax: number;
  ay: number;
  page: number;
};
/** Cells put side by side on pages `side` wide, in the order they come (the painter's). */
class Shelves {
  x = 0;
  y = 0;
  high = 0;
  page = 0;
  area = 0;
  constructor(readonly side: number) {}
  put(c: Cell) {
    if (this.x + c.bw > this.side) {
      this.x = 0;
      this.y += this.high;
      this.high = 0;
    }
    if (this.y + c.bh > this.side) {
      this.page++;
      this.x = this.y = this.high = 0;
    }
    c.ax = this.x;
    c.ay = this.y;
    c.page = this.page;
    this.x += c.bw;
    this.high = Math.max(this.high, c.bh);
    this.area += c.bw * c.bh;
  }
}
const pointsOf = (m: any, t: any) => {
  const out: number[][] = [];
  const see = (x: number, y: number) =>
    out.push([t[0] * x + t[2] * y + t[4], t[1] * x + t[3] * y + t[5]]);
  m.trace({ moveTo: see, lineTo: see, closePath() {} });
  return out;
};
/** Every face's fill and edge with the boxes the engine draws them in. */
function cellsOf(marks: any[], t: any, w: number, h: number) {
  const cells: Cell[] = [];
  for (const m of marks) {
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9;
    for (const [x, y] of pointsOf(m, t)) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    for (const kind of [0, 1] as const) {
      const pad = kind ? 2 + (m.stroke.width / 2) * Math.hypot(t[0], t[1]) : 2;
      const bx = Math.max(0, Math.floor(x0 - pad)),
        by = Math.max(0, Math.floor(y0 - pad));
      const bw = Math.min(w, Math.ceil(x1 + pad)) - bx,
        bh = Math.min(h, Math.ceil(y1 + pad)) - by;
      if (bw > 0 && bh > 0)
        cells.push({ m, kind, bx, by, bw, bh, ax: 0, ay: 0, page: 0 });
    }
  }
  return cells;
}
/** The boxes the engine itself draws them in, asked of it: what `same` holds the others to. */
function engineCells(marks: any[], t: any, w: number, h: number) {
  const cells: Cell[] = [];
  for (const m of marks) {
    let kind: 0 | 1 = 0;
    drawMarks(
      {
        paint(c: any) {
          cells.push({
            m,
            kind,
            bx: c.x,
            by: c.y,
            bw: c.width,
            bh: c.height,
            ax: 0,
            ay: 0,
            page: 0,
          });
          kind = 1;
        },
      } as any,
      new CoverBoxes(w, h) as any,
      [m],
      t,
    );
  }
  return cells;
}
/** A CoverCanvas that draws nothing. */
class CoverBoxes extends CoverCanvas {
  draw(box: any) {
    const c = clipped(box, this.width, this.height);
    return c ? ({ canvas: null, ...c } as any) : null;
  }
}
/** One cell drawn at its place on a page: points moved in JS and put on 1/256 px, or left to the canvas's transform. */
function drawCell(
  X: any,
  c: Cell,
  t: any,
  floored: boolean,
  ax = c.ax,
  ay = c.ay,
) {
  const dx = ax - c.bx,
    dy = ay - c.by;
  X.beginPath();
  if (floored) {
    // In the canvas's own order and floats: from the box's corner, then 1/256 px, then the page's place.
    const F = Math.fround;
    const at = (x: number, y: number) =>
      [
        Math.floor(
          F(F(F(t[0]) * F(x)) + F(F(F(t[2]) * F(y)) + F(t[4] - c.bx))) * 256,
        ) /
          256 +
          ax,
        Math.floor(
          F(F(F(t[1]) * F(x)) + F(F(F(t[3]) * F(y)) + F(t[5] - c.by))) * 256,
        ) /
          256 +
          ay,
      ] as const;
    c.m.trace({
      moveTo: (x: number, y: number) => X.moveTo(...at(x, y)),
      lineTo: (x: number, y: number) => X.lineTo(...at(x, y)),
      closePath: () => X.closePath(),
    });
  } else {
    X.setTransform(t[0], t[1], t[2], t[3], t[4] + dx, t[5] + dy);
    c.m.trace(X);
  }
  if (c.kind) {
    X.lineWidth = c.m.stroke.width * (floored ? Math.hypot(t[0], t[1]) : 1);
    X.lineJoin = 'round';
    X.strokeStyle = c.m.stroke.color;
    X.stroke();
  } else {
    // The face's own color, as the engine draws it: a black one is rounded otherwise (a level).
    X.fillStyle = c.m.fill.color;
    X.fill(c.m.fillRule ?? 'nonzero');
  }
  if (!floored) X.setTransform(1, 0, 0, 1, 0, 0);
}

/** 4: what the browser and the device say. */
async function info() {
  const adapter = await (navigator as any).gpu.requestAdapter({
    powerPreference: 'high-performance',
  });
  const device = await gpuDevice();
  const f16: any = {};
  for (const cpu of [false, true]) {
    try {
      const c: any = new OffscreenCanvas(64, 64);
      const x = c.getContext('2d', {
        colorType: 'float16',
        willReadFrequently: cpu,
      } as any);
      x.fillRect(0, 0, 9, 9);
      const texture = device.createTexture({
        size: [64, 64],
        format: 'rgba16float',
        usage: 2 | 16,
      });
      device.pushErrorScope('validation');
      device.queue.copyExternalImageToTexture(
        { source: c },
        { texture },
        [64, 64],
      );
      f16[cpu ? 'cpu' : 'gpu'] =
        (await device.popErrorScope())?.message ?? 'taken';
    } catch (e: any) {
      f16[cpu ? 'cpu' : 'gpu'] = `${e.name}: ${e.message}`;
    }
  }
  return {
    ua: navigator.userAgent,
    cores: navigator.hardwareConcurrency,
    adapter: {
      vendor: adapter.info.vendor,
      architecture: adapter.info.architecture,
      description: adapter.info.description,
    },
    adapterFeatures: [...adapter.features].sort(),
    deviceFeatures: [...device.features].sort(),
    maxTexture: device.limits.maxTextureDimension2D,
    maxBuffer: device.limits.maxBufferSize,
    float16Canvas: f16,
  };
}

/** 1: today's way. `faces`: worked out; `draw`: the covers drawn, nothing taken up; `up`: and taken up as the engine does; `all`: and laid. */
async function today(name: string, w: number, h: number, runs: number) {
  const device = await gpuDevice(),
    q = device.queue as any;
  const rows: any[] = [];
  let covers = 0,
    area = 0;
  for (let k = 0; k < runs; k++) {
    const { marks, t, faces } = marksOf(name, w, h);
    const row: any = { faces: ms(faces) };
    let last: any = null;
    covers = 0;
    area = 0;
    let s = now();
    drawMarks(
      {
        paint(c: any) {
          covers++;
          area += c.width * c.height;
          last = c;
        },
      } as any,
      new CoverCanvas(w, h),
      marks,
      t,
    );
    row.drawSaid = ms(now() - s);
    last.canvas.getContext('2d').getImageData(0, 0, 1, 1);
    row.draw = ms(now() - s);
    const taken = (c: any) => {
      const p = newPicture(device, c.width, c.height);
      device.queue.copyExternalImageToTexture(
        { source: c.canvas, origin: [0, 0] },
        { texture: p.texture, premultipliedAlpha: false },
        [c.width, c.height],
      );
      closePicture(device, p);
    };
    s = now();
    drawMarks({ paint: taken } as any, new CoverCanvas(w, h), marks, t);
    row.upSaid = ms(now() - s);
    await q.onSubmittedWorkDone();
    row.up = ms(now() - s);
    const spent: any = { cover: 0, upload: 0, submit: 0 },
      count: any = { upload: 0, submit: 0 };
    const { copyExternalImageToTexture: up, submit } = q;
    const draw = CoverCanvas.prototype.draw;
    q.copyExternalImageToTexture = (...a: any[]) => {
      const b = now();
      up.apply(q, a);
      spent.upload += now() - b;
      count.upload++;
    };
    q.submit = (...a: any[]) => {
      const b = now();
      submit.apply(q, a);
      spent.submit += now() - b;
      count.submit++;
    };
    CoverCanvas.prototype.draw = function (...a: any[]) {
      const b = now();
      const r = (draw as any).apply(this, a);
      spent.cover += now() - b;
      return r;
    };
    try {
      s = now();
      const p = drawnPicture(device, w, h, (sink, cover) =>
        drawMarks(sink, cover, marks, t),
      );
      row.allSaid = ms(now() - s);
      await q.onSubmittedWorkDone();
      row.all = ms(now() - s);
      closePicture(device, p);
    } finally {
      q.copyExternalImageToTexture = up;
      q.submit = submit;
      CoverCanvas.prototype.draw = draw;
    }
    row.inAll = {
      ...Object.fromEntries(
        Object.entries(spent).map(([a, b]: any) => [a, ms(b)]),
      ),
      ...count,
    };
    rows.push(row);
  }
  return { name, w, covers, coverMP: ms(area / 1e6), rows };
}
/** The old engine's way: every face on one canvas. */
async function whole(name: string, w: number, h: number, cpu: boolean) {
  const { marks, t } = marksOf(name, w, h);
  const out: number[] = [];
  for (let k = 0; k < 3; k++) {
    const x = canvasOf(w, h, cpu);
    const s = now();
    for (const m of marks) {
      x.setTransform(...t);
      x.beginPath();
      m.trace(x);
      x.fillStyle = m.fill.color;
      x.fill(m.fillRule ?? 'nonzero');
      x.strokeStyle = m.stroke.color;
      x.lineWidth = m.stroke.width;
      x.lineJoin = 'round';
      x.stroke();
    }
    x.getImageData(w >> 1, h >> 1, 1, 1);
    out.push(ms(now() - s));
  }
  return { name, w, cpu, ms: out };
}

const LAY = (
  w: number,
  h: number,
) => `struct V { @builtin(position) p: vec4f, @location(0) @interpolate(flat) at: vec2f, @location(1) @interpolate(flat) c: vec3f };
@group(0) @binding(0) var page: texture_2d<f32>;
@vertex fn v(@builtin(vertex_index) i: u32, @location(0) box: vec4f, @location(1) cell: vec4f, @location(2) color: vec4f) -> V { let q = vec2f(f32(i & 1u), f32(i >> 1u)); let p = box.xy + q * box.zw; var o: V; o.p = vec4f(p.x / ${w}.0 * 2.0 - 1.0, 1.0 - p.y / ${h}.0 * 2.0, 0.0, 1.0); o.at = cell.xy - box.xy; o.c = color.rgb; return o; }
@fragment fn f(v: V) -> @location(0) vec4f { let a = textureLoad(page, vec2i(floor(v.p.xy)) + vec2i(v.at), 0).a; if (a <= 0.0) { discard; } return vec4f(v.c * a, a); }`;
/** 3: the faces drawn many to a page of `side`, each page taken up once and laid by one draw of blended boxes. `step` waits after each part, to tell them apart. */
async function paged(
  name: string,
  w: number,
  h: number,
  side: number,
  cpu: boolean,
  runs: number,
  floored = true,
) {
  const device = await gpuDevice();
  if (!device.features.has('float32-blendable'))
    return { name, error: 'no float32-blendable' };
  const module = device.createShaderModule({ code: LAY(w, h) });
  const attr = (k: number) => ({
    shaderLocation: k,
    offset: k * 16,
    format: 'float32x4' as const,
  });
  const over = {
    srcFactor: 'one' as const,
    dstFactor: 'one-minus-src-alpha' as const,
    operation: 'add' as const,
  };
  const pipe = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'v',
      buffers: [
        {
          arrayStride: 48,
          stepMode: 'instance',
          attributes: [0, 1, 2].map(attr),
        },
      ],
    },
    fragment: {
      module,
      entryPoint: 'f',
      targets: [{ format: 'rgba32float', blend: { color: over, alpha: over } }],
    },
    primitive: { topology: 'triangle-strip' },
  });
  const rows: any[] = [];
  let pages = 0,
    area = 0;
  for (let k = 0; k <= runs; k++) {
    const step = k === runs;
    const s0 = now();
    const { marks, t, faces } = marksOf(name, w, h);
    const cells = cellsOf(marks, t, w, h),
      shelves = new Shelves(side);
    for (const c of cells) shelves.put(c);
    pages = shelves.page + 1;
    area = shelves.area;
    const packed = now() - s0;
    const page = device.createTexture({ size: [side, side], ...RGBA8 }),
      out = device.createTexture({
        size: [w, h],
        format: 'rgba32float',
        usage: 1 | 4 | 16,
      });
    const data = new Float32Array(cells.length * 12);
    cells.forEach((c, i) => {
      const n = parseInt(c.m.fill.color.slice(1, 7), 16);
      data.set(
        [
          c.bx,
          c.by,
          c.bw,
          c.bh,
          c.ax,
          c.ay,
          0,
          0,
          (n >> 16) / 255,
          ((n >> 8) & 255) / 255,
          (n & 255) / 255,
          1,
        ],
        i * 12,
      );
    });
    const buffer = device.createBuffer({
      size: data.byteLength,
      usage: 32 | 8,
    });
    device.queue.writeBuffer(buffer, 0, data);
    const X = canvasOf(side, side, cpu);
    const bind = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: page.createView() }],
    });
    let record = 0,
      up = 0,
      drawn = 0,
      laid = 0,
      longest = 0,
      from = 0;
    for (let p = 0; p < pages; p++) {
      let to = from;
      while (to < cells.length && cells[to].page === p) to++;
      let s = now();
      X.clearRect(0, 0, side, side);
      for (let i = from; i < to; i++) drawCell(X, cells[i], t, floored);
      record += now() - s;
      const high = Math.min(
        side,
        Math.max(...cells.slice(from, to).map((c) => c.ay + c.bh)),
      );
      const u = now();
      device.queue.copyExternalImageToTexture(
        { source: X.canvas },
        { texture: page, premultipliedAlpha: true },
        [side, high],
      );
      up += now() - u;
      if (step) {
        await device.queue.onSubmittedWorkDone();
        drawn += now() - s;
      }
      s = now();
      const e = device.createCommandEncoder();
      const pass = e.beginRenderPass({
        colorAttachments: [
          {
            view: out.createView(),
            loadOp: p ? 'load' : 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          },
        ],
      });
      pass.setPipeline(pipe);
      pass.setBindGroup(0, bind);
      pass.setVertexBuffer(0, buffer);
      pass.draw(4, to - from, 0, from);
      pass.end();
      device.queue.submit([e.finish()]);
      if (step) {
        await device.queue.onSubmittedWorkDone();
        laid += now() - s;
        longest = Math.max(longest, now() - s);
      }
      from = to;
    }
    const said = now() - s0;
    await device.queue.onSubmittedWorkDone();
    const all = now() - s0;
    rows.push(
      step
        ? {
            parts: true,
            faces: ms(faces),
            pack: ms(packed - faces),
            record: ms(record),
            takeUpCalls: ms(up),
            'draw and take up': ms(drawn),
            lay: ms(laid),
            longestLay: ms(longest),
            all: ms(all),
          }
        : {
            faces: ms(faces),
            record: ms(record),
            takeUpCalls: ms(up),
            said: ms(said),
            all: ms(all),
          },
    );
    page.destroy();
    out.destroy();
    buffer.destroy();
  }
  return { name, w, side, cpu, floored, pages, areaMP: ms(area / 1e6), rows };
}

const spread = (list: number[]) => {
  const by: Record<number, number> = {};
  for (const v of list) by[v] = (by[v] ?? 0) + 1;
  return Object.fromEntries(
    Object.entries(by)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12),
  );
};
/** 2: the covers as the engine draws them one by one, against other ways to draw the same faces: pixels that differ and by how much, and the picture they lay. */
async function same(name: string, w: number, h: number, most: number) {
  const device = await gpuDevice();
  const S = 4096;
  const { marks: all, t } = marksOf(name, w, h);
  // A face past the picture's edge is drawn past its box too, onto its neighbours on a page: left out, and counted.
  const every = all.filter((m) =>
    pointsOf(m, t).every(([x, y]) => x > 3 && y > 3 && x < w - 3 && y < h - 3),
  );
  // As many of the faces, evenly, as `most` pages hold.
  let marks = every,
    cells = engineCells(marks, t, w, h);
  const shelves = new Shelves(S);
  for (const c of cells) shelves.put(c);
  let stride = 1;
  while (new Set(cells.map((c) => c.page)).size > most) {
    stride++;
    marks = every.filter((_, i) => i % stride === 0);
    cells = engineCells(marks, t, w, h);
    const again = new Shelves(S);
    for (const c of cells) again.put(c);
  }
  const pages = cells.length ? cells[cells.length - 1].page + 1 : 0;
  const texture = () => device.createTexture({ size: [S, S, pages], ...RGBA8 });
  const alphas = async (from: GPUTexture) => {
    const out: Uint8Array[] = [];
    for (let p = 0; p < pages; p++) {
      const b = device.createBuffer({ size: S * S * 4, usage: 1 | 8 }),
        e = device.createCommandEncoder();
      e.copyTextureToBuffer(
        { texture: from, origin: [0, 0, p] },
        { buffer: b, bytesPerRow: S * 4 },
        [S, S],
      );
      device.queue.submit([e.finish()]);
      await b.mapAsync(1);
      const d = new Uint8Array(b.getMappedRange()),
        a = new Uint8Array(S * S);
      for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
      out.push(a);
      b.destroy();
    }
    from.destroy();
    return out;
  };
  const oneByOne = async (cover: CoverCanvas) => {
    const to = texture();
    let i = 0,
      off = 0;
    drawMarks(
      {
        paint(c: any) {
          const cell = cells[i++];
          if (
            cell.bx !== c.x ||
            cell.by !== c.y ||
            cell.bw !== c.width ||
            cell.bh !== c.height
          )
            off++;
          device.queue.copyExternalImageToTexture(
            { source: c.canvas, origin: [0, 0] },
            {
              texture: to,
              origin: [cell.ax, cell.ay, cell.page],
              premultipliedAlpha: false,
            },
            [Math.min(c.width, cell.bw), Math.min(c.height, cell.bh)],
          );
        },
      } as any,
      cover,
      marks,
      t,
    );
    return { a: await alphas(to), off };
  };
  /** One canvas the size of the engine's largest cover, each cell alone at its corner, points on 1/256 px. */
  const alone = async (floored: boolean) => {
    const to = texture();
    const X = canvasOf(
      Math.max(...cells.map((c) => c.bw)),
      Math.max(...cells.map((c) => c.bh)),
      false,
    );
    for (const c of cells) {
      X.clearRect(0, 0, c.bw, c.bh);
      drawCell(X, c, t, floored, 0, 0);
      device.queue.copyExternalImageToTexture(
        { source: X.canvas, origin: [0, 0] },
        {
          texture: to,
          origin: [c.ax, c.ay, c.page],
          premultipliedAlpha: false,
        },
        [c.bw, c.bh],
      );
    }
    return alphas(to);
  };
  const together = async (side: number, cpu: boolean, floored: boolean) => {
    const to = texture(),
      mine = cells.map((c) => ({ ...c })),
      own = new Shelves(side);
    for (const c of mine) own.put(c);
    const X = canvasOf(side, side, cpu),
      page = device.createTexture({ size: [side, side], ...RGBA8 });
    let from = 0;
    for (let p = 0; p <= own.page; p++) {
      X.clearRect(0, 0, side, side);
      let i = from;
      for (; i < mine.length && mine[i].page === p; i++)
        drawCell(X, mine[i], t, floored);
      device.queue.copyExternalImageToTexture(
        { source: X.canvas },
        { texture: page, premultipliedAlpha: false },
        [side, side],
      );
      const e = device.createCommandEncoder();
      for (; from < i; from++) {
        const c = mine[from],
          d = cells[from];
        e.copyTextureToTexture(
          { texture: page, origin: [c.ax, c.ay] },
          { texture: to, origin: [d.ax, d.ay, d.page] },
          [c.bw, c.bh],
        );
      }
      device.queue.submit([e.finish()]);
    }
    page.destroy();
    return alphas(to);
  };
  /** The fills of three- and four-cornered faces as WebGPU's own four samples cover them. */
  const samples = async () => {
    const to = texture(),
      module = device.createShaderModule({
        code: `@vertex fn v(@location(0) p: vec2f) -> @builtin(position) vec4f { return vec4f(p.x / ${S / 2}.0 - 1.0, 1.0 - p.y / ${S / 2}.0, 0.0, 1.0); } @fragment fn f() -> @location(0) vec4f { return vec4f(1.0); }`,
      });
    const pipe = device.createRenderPipeline({
      layout: 'auto',
      vertex: {
        module,
        buffers: [
          {
            arrayStride: 8,
            attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }],
          },
        ],
      },
      fragment: { module, targets: [{ format: 'rgba8unorm' }] },
      multisample: { count: 4 },
    });
    const many = device.createTexture({
      size: [S, S],
      format: 'rgba8unorm',
      usage: 16,
      sampleCount: 4,
    });
    for (let p = 0; p < pages; p++) {
      const at: number[] = [];
      for (const c of cells) {
        if (c.kind || c.page !== p) continue;
        const q = pointsOf(c.m, t).map(([x, y]) => [
          x - c.bx + c.ax,
          y - c.by + c.ay,
        ]);
        if (q.length > 4) continue;
        for (let i = 2; i < q.length; i++)
          at.push(...q[0], ...q[i - 1], ...q[i]);
      }
      if (!at.length) continue;
      const b = device.createBuffer({ size: at.length * 4, usage: 32 | 8 });
      device.queue.writeBuffer(b, 0, new Float32Array(at));
      const e = device.createCommandEncoder(),
        pass = e.beginRenderPass({
          colorAttachments: [
            {
              view: many.createView(),
              resolveTarget: to.createView({
                dimension: '2d',
                baseArrayLayer: p,
                arrayLayerCount: 1,
              }),
              loadOp: 'clear',
              storeOp: 'discard',
            },
          ],
        });
      pass.setPipeline(pipe);
      pass.setVertexBuffer(0, b);
      pass.draw(at.length / 2);
      pass.end();
      device.queue.submit([e.finish()]);
    }
    many.destroy();
    return alphas(to);
  };
  const laid = (a: Uint8Array[]) => {
    const out = new Float32Array(w * h * 4);
    for (const c of cells) {
      const n = parseInt(c.m.fill.color.slice(1, 7), 16),
        rgb = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      for (let y = 0; y < c.bh; y++)
        for (let x = 0; x < c.bw; x++) {
          const v = a[c.page][(c.ay + y) * S + c.ax + x] / 255;
          if (!v) continue;
          const q = ((c.by + y) * w + c.bx + x) * 4;
          for (let i = 0; i < 3; i++)
            out[q + i] = rgb[i] * v + out[q + i] * (1 - v);
          out[q + 3] = v + out[q + 3] * (1 - v);
        }
    }
    return out;
  };
  const first = await oneByOne(new CoverCanvas(w, h));
  const ref = first.a;
  const picture = stride === 1 && w * h < 4e6 ? laid(ref) : null;
  const levels: number[][] = [[], []];
  for (const c of cells)
    for (let y = 0; y < c.bh; y++)
      for (let x = 0; x < c.bw; x++) {
        const v = ref[c.page][(c.ay + y) * S + c.ax + x];
        if (v && v < 255) levels[c.kind].push(v);
      }
  const against = (a: Uint8Array[], fillsOnly = false) => {
    const out: any = {};
    for (const kind of [0, 1]) {
      if (kind && fillsOnly) continue;
      let px = 0,
        max = 0,
        faces = 0;
      const by: number[] = [];
      for (const c of cells) {
        if (c.kind !== kind || (fillsOnly && pointsOf(c.m, t).length > 4))
          continue;
        let any = false;
        for (let y = 0; y < c.bh; y++)
          for (let x = 0; x < c.bw; x++) {
            const i = (c.ay + y) * S + c.ax + x;
            const e = Math.abs(a[c.page][i] - ref[c.page][i]);
            if (e) {
              px++;
              any = true;
              max = Math.max(max, e);
              by.push(e);
            }
          }
        if (any) faces++;
      }
      out[kind ? 'edges' : 'fills'] = { faces, px, max, by: spread(by) };
    }
    if (picture && !fillsOnly) {
      const got = laid(a);
      let max = 0,
        px = 0,
        over1 = 0,
        over = 0;
      for (let p = 0; p < w * h; p++) {
        let e = 0;
        for (let i = 0; i < 4; i++)
          e = Math.max(e, Math.abs(got[p * 4 + i] - picture[p * 4 + i]));
        e *= 255;
        if (e > 1e-3) px++;
        if (e > 1) over1++;
        if (e > 255 / 4096) over++;
        max = Math.max(max, e);
      }
      out.picture = {
        max: ms(max * 100) / 100,
        px,
        overThreshold: over,
        over1,
      };
    }
    return out;
  };
  const out: any = {
    name,
    w,
    faces: all.length,
    pastTheEdge: all.length - every.length,
    looked: marks.length,
    pages,
    boxesOff: first.off,
    partly: { fills: levels[0].length, edges: levels[1].length },
    levels: { fills: spread(levels[0]), edges: spread(levels[1]) },
  };
  const say = async (
    key: string,
    make: () => Promise<Uint8Array[]>,
    fillsOnly = false,
  ) => {
    try {
      out[key] = against(await make(), fillsOnly);
    } catch (e: any) {
      out[key] = `${e.name}: ${e.message}`;
    }
  };
  await say('again', async () => (await oneByOne(new CoverCanvas(w, h))).a);
  await say('alone, on 1/256', () => alone(true));
  await say('alone, left', () => alone(false));
  await say('4096 gpu, on 1/256', () => together(4096, false, true));
  await say('4096 gpu, left', () => together(4096, false, false));
  await say('2048 gpu, on 1/256', () => together(2048, false, true));
  await say('4096 cpu, on 1/256', () => together(4096, true, true));
  await say('four samples in WebGPU', samples, true);
  return out;
}
Object.assign(globalThis, { info, today, whole, paged, same });
