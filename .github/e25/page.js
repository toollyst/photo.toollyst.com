// E-25's questions, asked of a build before (`before`) and after (`after`)
// in one page, each on its own device (whether it is a software one is
// known to the build that opened it): whether both paint the very same
// floats, and where the time of a run after goes.
const ROWS = {
  'heal 100 spots': Array.from({ length: 100 }, (_, k) => ({
    erase: false,
    size: 1,
    soft: 30,
    points: [((k % 10) + 0.5) / 10, (Math.floor(k / 10) + 0.5) / 10],
  })),
  'heal spot 20 %': [{ erase: false, size: 20, soft: 30, points: [0.5, 0.5] }],
  'heal a wire': [
    { erase: false, size: 1, soft: 30, points: [0.05, 0.05, 0.95, 0.95] },
  ],
  // One copied from a place given, a part of it taken back: the bench's `heal`.
  'heal copied': [
    {
      erase: false,
      size: 10,
      soft: 50,
      points: [0.3, 0.4, 0.5, 0.45],
      from: { x: 0.6, y: 0.62 },
    },
    { erase: true, size: 5, soft: 0, points: [0.38, 0.42, 0.45, 0.43] },
  ],
  // A face's spots, over and beside each other, some taken back.
  'heal a face': Array.from({ length: 100 }, (_, k) => ({
    erase: k % 17 === 9,
    size: 0.6 + ((k * 7) % 10) / 8,
    soft: (k * 23) % 101,
    points: [
      0.4 + ((k * 0.618034) % 1) * 0.2,
      0.3 + ((k * 0.381966 + 0.1) % 1) * 0.4,
    ],
  })),
};

const context = (device) => ({ device, under: null });

async function painted(build, row, width, height, how) {
  const device = await build.gpuDevice();
  build.forgetStrokeDrawings();
  const input = build.pictureOfBytes(device, build.pictureOf(width, height));
  const props = { ...build.defaultsOf(build.heal.props), strokes: ROWS[row] };
  const made = how
    ? await how(input, props)
    : await build.gpuHeal(input, props, context(device));
  const floats = await build.floatsOf(device, made);
  build.closePicture(device, input);
  build.closePicture(device, made);
  build.forgetStrokeDrawings();
  build.emptyPool();
  return floats;
}

/** Floats with other bits, the farthest two, and the first strokes whose own middles hold one. */
function apart(a, b, row, width, height) {
  const [one, other] = [new Uint32Array(a.buffer), new Uint32Array(b.buffer)];
  let count = 0;
  let farthest = 0;
  for (let i = 0; i < one.length; i++) {
    if (one[i] === other[i]) continue;
    count++;
    farthest = Math.max(farthest, Math.abs(a[i] - b[i]));
  }
  if (!count) return { count };
  const strokes = [];
  ROWS[row].forEach(({ size, points: [x, y] }, k) => {
    const reach = Math.ceil(((size / 100) * Math.min(width, height)) / 2) + 4;
    let own = 0;
    for (
      let py = Math.max(0, Math.round(y * height) - reach);
      py < Math.min(height, y * height + reach);
      py++
    )
      for (
        let px = Math.max(0, Math.round(x * width) - reach);
        px < Math.min(width, x * width + reach);
        px++
      )
        for (let c = 0; c < 4; c++)
          if (
            one[(py * width + px) * 4 + c] !== other[(py * width + px) * 4 + c]
          )
            own++;
    if (own) strokes.push([k, own]);
  });
  return { count, farthest, strokes: strokes.slice(0, 8), of: strokes.length };
}

globalThis.info = async () => {
  const { adapterInfo, limits } = await before.gpuDevice();
  return {
    vendor: adapterInfo?.vendor,
    architecture: adapterInfo?.architecture,
    side: limits.maxTextureDimension2D,
  };
};

/** Both builds' pictures of a row, bit for bit; the build before twice, which says how steady the machine is; and where they differ, each way the build after has of asking. */
globalThis.same = async (row, width, height, ways = false) => {
  const was = await painted(before, row, width, height);
  const again = await painted(before, row, width, height);
  const is = await painted(after, row, width, height);
  let drawn = 0;
  for (let i = 3; i < was.length; i += 4) if (was[i]) drawn++;
  const out = {
    row,
    size: `${width}x${height}`,
    drawn,
    'before twice': apart(was, again, row, width, height),
    'before and after': apart(was, is, row, width, height),
  };
  if (ways || out['before and after'].count) {
    for (const [name, limits] of Object.entries({
      'each alone, all round it': { bytes: 1, samples: false },
      'together, all round': { samples: false },
      'by samples': { samples: true },
    })) {
      const device = await after.gpuDevice();
      const other = await painted(after, row, width, height, (input, props) =>
        parts.healedStrokes(input, props, context(device), limits),
      );
      out[name] = apart(was, other, row, width, height);
    }
  }
  return out;
};

/** A row's run after, its parts one at a time, each once what was asked before it is done (ms): the median of `runs`. */
globalThis.split = async (row, width, height, runs) => {
  const device = await after.gpuDevice();
  const done = () => device.queue.onSubmittedWorkDone();
  const all = [];
  let waited = 0;
  const { mapAsync } = GPUBuffer.prototype;
  GPUBuffer.prototype.mapAsync = async function (...given) {
    const from = performance.now();
    await mapAsync.apply(this, given);
    waited += performance.now() - from;
  };
  for (let run = 0; run <= runs; run++) {
    after.forgetStrokeDrawings();
    const input = after.pictureOfBytes(device, after.pictureOf(width, height));
    const props = { ...after.defaultsOf(after.heal.props), strokes: ROWS[row] };
    await done();
    const t = {
      'brushes drawn': 0,
      'brushes put up': 0,
      'page read': 0,
      'round read': 0,
      'of it waited': 0,
      search: 0,
      membrane: 0,
    };
    const time = async (name, work) => {
      const from = performance.now();
      const made = await work();
      t[name] += performance.now() - from;
      return made;
    };
    const { retouch, strokes } = parts.gpuRetouching(
      'heal',
      after.heal.props,
      props,
      device,
      input,
      null,
    );
    const on = strokes.map((stroke) => ({
      stroke,
      box: retouch.boxOf(stroke, parts.EDGE),
    }));
    const [page, ...more] = parts.brushPages(
      on.map(({ box }) => box),
      38_400_000,
    );
    if (more.length) throw new Error('More than a page.');
    const canvas = await time('brushes drawn', () =>
      parts.brushesOn(page, (i) =>
        parts.strokeCoverage(on[i].stroke, on[i].box, width, height),
      ),
    );
    await done();
    const brushes = await time('brushes put up', async () => {
      const whole = after.pictureOfBitmap(device, canvas);
      await done();
      if (on.length === 1) return [whole];
      const cut = parts.boxesOfPicture(
        device,
        whole,
        on.map(({ box: { width: w, height: h } }, i) => ({
          ...page.at[i],
          width: w,
          height: h,
        })),
      );
      after.closePicture(device, whole);
      await done();
      return cut;
    });
    const values = await time('page read', () =>
      parts.alphaOf(canvas, parts.FAINT),
    );
    const whole = { x: 0, y: 0, width: page.width, height: page.height };
    const spots = await time('search', () =>
      on.map(({ stroke, box }, i) => {
        const hole = parts.valuesIn(
          { box: whole, values },
          { ...page.at[i], width: box.width, height: box.height },
        );
        const brush = Math.max(1, parts.brushPixels(stroke, width, height));
        const around = parts.areaRound(box, brush, width, height);
        const own = {
          box: { ...box, x: box.x - around.x, y: box.y - around.y },
          values: hole,
        };
        const search = parts.SpotSearch.of(
          own,
          around.width,
          around.height,
          brush,
        );
        return {
          box,
          hole,
          around,
          search,
          samples: search.mostRead * 16 < parts.boxesBytes([around]),
        };
      }),
    );
    const places = new Map();
    for (const [i, spot] of spots.entries()) {
      if (!places.has(i)) {
        waited = 0;
        if (spot.samples) {
          places.set(
            i,
            await time('round read', () =>
              retouch.spotted(spot.around, spot.search),
            ),
          );
        } else {
          const turns = spots.map(({ box, around }) => ({ box, around }));
          const together = parts.readTogether(turns, i, 38_400_000, (around) =>
            parts.boxesBytes([around]),
          );
          const levels = await time('round read', () =>
            retouch.read(together.map((j) => spots[j].around)),
          );
          await time('search', () => {
            for (const [k, j] of together.entries())
              places.set(j, spots[j].search.within(levels[k]));
          });
        }
        t['of it waited'] += waited;
      }
      const place = places.get(i);
      if (!place) continue;
      await time('membrane', async () => {
        const source = retouch.shown(parts.moved(spot.box, place));
        const met = retouch.shown(spot.box);
        const healed = await parts.healedPicture(
          device,
          met,
          source,
          spot.hole,
        );
        after.closePicture(device, met);
        after.closePicture(device, source);
        retouch.paint(spot.box, healed, brushes[i]);
        after.closePicture(device, healed);
        await done();
      });
    }
    for (const brush of brushes) after.closePicture(device, brush);
    after.closePicture(device, input);
    after.closePicture(device, retouch.painted);
    if (run) all.push(t);
  }
  GPUBuffer.prototype.mapAsync = mapAsync;
  const out = { row, size: `${width}x${height}` };
  for (const name of Object.keys(all[0])) {
    const each = all.map((t) => t[name]).sort((a, b) => a - b);
    out[name] = Math.round(each[each.length >> 1] * 10) / 10;
  }
  return out;
};
