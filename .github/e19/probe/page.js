// Each case timed, and its floats held to the filter's before E-19 where asked.
(async () => {
  const {
    gpuDevice,
    rankRows,
    newPicture,
    floatsOf,
    closePicture,
    old,
    rows,
  } = api;
  const d = await gpuDevice();
  const drawn = (name, width, height) => {
    const out = newPicture(d, width, height);
    for (let top = 0; top < height; top += 640) {
      const n = Math.min(640, height - top);
      d.queue.writeTexture(
        { texture: out.texture, origin: [0, top] },
        rankRows(name, width, top, n),
        { bytesPerRow: width * 16, rowsPerImage: n },
        [width, n],
      );
    }
    return out;
  };
  const ways = {
    old: (pic, r) => old.rankPicture(d, pic, r, 0.5),
    planes: (pic, r, how) => planes(d, pic, r, how),
    tiles: (pic, r, how) => tiles(d, pic, r, how),
    rows: (pic, r, how) =>
      rows.histogramRank(d, pic, r, ((2 * r + 1) ** 2 - 1) / 2, {
        ...rows.SWEEP,
        counts: 1 << 30,
        ...how,
      }),
  };
  let at = '',
    pic = null;
  for (const c of ARGS) {
    const {
      picture = 'photo',
      width = 6000,
      height = 4000,
      r,
      way,
      how = {},
      runs = 3,
      check,
    } = c;
    const key = [picture, width, height].join(' ');
    if (key !== at) {
      if (pic) pic.texture.destroy();
      pic = drawn(picture, width, height);
      at = key;
      await d.queue.onSubmittedWorkDone();
    }
    const ms = [];
    let out;
    try {
      for (let i = 0; i <= runs; i++) {
        const s = performance.now();
        out = await ways[way](pic, r, how);
        await d.queue.onSubmittedWorkDone();
        ms.push(Math.round(performance.now() - s));
        if (i < runs) closePicture(d, out);
      }
      let apart = '';
      if (check) {
        const a = new Uint32Array((await floatsOf(d, out)).buffer);
        const q = await ways.old(pic, r);
        const b = new Uint32Array((await floatsOf(d, q)).buffer);
        closePicture(d, q);
        let n = 0;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
        apart = `, floats apart ${n}`;
      }
      closePicture(d, out);
      console.log(
        `${key} r${r} ${way} ${JSON.stringify(how)}: first ${ms[0]}, then ${ms.slice(1).join(' ')}${apart}`,
      );
    } catch (error) {
      console.log(`${key} r${r} ${way} ${JSON.stringify(how)}: ${error}`);
    }
  }
  return 'done';
})();
