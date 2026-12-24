// How long each submit of the filter holds the GPU, told two ways: as the
// engine hands them over, all of them at once (when each was asked, and
// when the page heard it was done), and one at a time, each handed over
// only when the one before it is done.
(async () => {
  const { gpuDevice, rankRows, newPicture, closePicture } = api;
  const { watchSubmits, old } = api;
  const d = await gpuDevice();
  const q = d.queue;
  const now = () => performance.now();
  const tenth = (ms) => Math.round(ms * 10) / 10;
  const drawn = (name, width, height) => {
    const out = newPicture(d, width, height);
    for (let top = 0; top < height; top += 640) {
      const n = Math.min(640, height - top);
      q.writeTexture(
        { texture: out.texture, origin: [0, top] },
        rankRows(name, width, top, n),
        { bytesPerRow: width * 16, rowsPerImage: n },
        [width, n],
      );
    }
    return out;
  };
  const own = {
    submit: q.submit,
    writeBuffer: q.writeBuffer,
    onSubmittedWorkDone: q.onSubmittedWorkDone,
    createBuffer: d.createBuffer,
  };

  /** `run` as it is: each submit's [asked, done] from its start, and when its own code let go of the page. */
  const atOnce = async (run) => {
    const began = now();
    const ends = [];
    q.submit = (buffers) => {
      const asked = now();
      own.submit.call(q, buffers);
      ends.push(
        own.onSubmittedWorkDone
          .call(q)
          .then(() => [tenth(asked - began), tenth(now() - began)]),
      );
    };
    let beats = 0;
    let gap = 0;
    let last = began;
    const beat = setInterval(() => {
      beats++;
      gap = Math.max(gap, now() - last);
      last = now();
    }, 1);
    const out = await run();
    q.submit = own.submit;
    const told = await Promise.all(ends);
    clearInterval(beat);
    closePicture(d, out);
    return { told, beats, gap: tenth(gap) };
  };

  /** `run` with all it asks of the GPU done in order, a submit only once the one before is done: each one's ms. */
  const oneByOne = async (run) => {
    const ms = [];
    let turn = Promise.resolve();
    const then = (work) => {
      turn = turn.then(work);
      return turn;
    };
    q.submit = (buffers) => {
      then(async () => {
        const start = now();
        own.submit.call(q, buffers);
        await own.onSubmittedWorkDone.call(q);
        ms.push(tenth(now() - start));
      });
    };
    q.writeBuffer = (buffer, at, data) => {
      const kept = data.slice();
      then(() => own.writeBuffer.call(q, buffer, at, kept));
    };
    d.createBuffer = (descriptor) => {
      const buffer = own.createBuffer.call(d, descriptor);
      const { destroy, mapAsync } = buffer;
      buffer.destroy = () => {
        then(() => destroy.call(buffer));
      };
      buffer.mapAsync = (...given) => then(() => mapAsync.apply(buffer, given));
      return buffer;
    };
    const out = await run();
    q.submit = own.submit;
    q.writeBuffer = own.writeBuffer;
    d.createBuffer = own.createBuffer;
    await turn;
    closePicture(d, out);
    return ms;
  };

  let at = '';
  let pic = null;
  for (const {
    picture = 'photo',
    width = 6000,
    height = 4000,
    r,
    way,
  } of ARGS) {
    const key = [picture, width, height].join(' ');
    if (key !== at) {
      if (pic) closePicture(d, pic);
      pic = drawn(picture, width, height);
      at = key;
      await q.onSubmittedWorkDone();
    }
    const run = () => (way === 'old' ? old : api).rankPicture(d, pic, r, 0.5);
    const timed = async () => {
      const start = now();
      const out = await run();
      await q.onSubmittedWorkDone();
      closePicture(d, out);
      return tenth(now() - start);
    };
    const name = `${self.document ? 'page' : 'worker'}, ${way ?? 'now'}: ${key} r${r}`;
    await timed();
    console.log(
      `${name}: whole ${await timed()} ${await timed()} ${await timed()}`,
    );
    for (let k = 0; k < 3; k++) {
      const watch = watchSubmits(d);
      closePicture(d, await run());
      const { submits, longest } = await watch.stop();
      const each = await oneByOne(run);
      const sorted = [...each].sort((a, b) => b - a);
      console.log(
        `${name}: watched ${submits} submits, longest ${longest}; one at a time ${each.length}, longest ${sorted.slice(0, 5).join(' ')}, middle ${sorted[each.length >> 1]}, together ${tenth(each.reduce((a, b) => a + b, 0))}`,
      );
      if (k === 0) console.log(`${name}: each ${each.join(' ')}`);
    }
    const { told, beats, gap } = await atOnce(run);
    console.log(
      `${name}: asked–done ${told.map((t) => t.join('–')).join(' ')}; the page's beats ${beats}, farthest apart ${gap}`,
    );
  }
  return 'done';
})();
