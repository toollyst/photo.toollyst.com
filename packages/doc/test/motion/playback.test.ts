import { applyAffine } from '@photo/engine';
import { describe, expect, it } from 'vitest';
import type { PhotoDocument } from '../../src';
import {
  addFrame,
  finePieces,
  frameDocument,
  framePieces,
  frameStarts,
  pieceAt,
  pieceInFrame,
  placedBounds,
  placeVideo,
  playPieces,
  setFrame,
  setKey,
  setTrack,
  timelineDocument,
  timelineOf,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const SIZE = { width: 1000, height: 500 };

const box = (x: number) => ({
  x,
  y: 0.2,
  width: 0.2,
  height: 0.4,
  rotation: 0,
});

/** A photo with a layer for each of these, bottom first: its document and the layers' ids. */
function stack(...layers: { toolId?: string; values?: object }[]) {
  let photo: PhotoDocument = EMPTY;
  const ids = layers.map(({ toolId = 'layer:shape', values = {} }, i) => {
    const made = layered(photo, toolId, {
      values: {
        ...(toolId === 'layer:shape' ? { placement: box(i / 10) } : {}),
        ...values,
      },
      name: `Layer ${i + 1}`,
    });
    photo = made.photo;
    const step = photo.steps.find((each) => each.id === made.id);
    return step?.groupId ?? made.id;
  });
  return { photo, ids };
}

const track = (photo: PhotoDocument, id: string) =>
  after(photo, setTrack(photo, id, { start: 1, fadeIn: 1 }));

describe('what a timeline is played by', () => {
  it('is one picture while nothing moves', () => {
    const { photo } = stack({}, {});
    const pieces = playPieces(photo, SIZE);
    expect(pieces).toHaveLength(1);
    expect(pieces?.[0].moves).toBeNull();
    expect(pieces?.[0].plan).toMatchObject({ draw: [], clear: false });
  });

  it('is a picture for each layer that moves, and one for those between', () => {
    const { photo, ids } = stack({}, {}, {}, {}, {});
    const moved = track(track(photo, ids[1]), ids[4]);
    const pieces = playPieces(moved, SIZE);
    expect(pieces?.map(({ moves }) => moves?.id ?? null)).toEqual([
      null,
      ids[1],
      null,
      ids[4],
    ]);
    // The two between are drawn together, by themselves.
    expect(pieces?.[2].plan.clear).toBe(true);
    expect(new Set(pieces?.[2].plan.draw.map(({ board }) => board))).toEqual(
      new Set([ids[2], ids[3]]),
    );
  });

  it('has a hidden layer nowhere', () => {
    const { photo, ids } = stack({}, {}, {});
    const hidden = {
      ...track(photo, ids[0]),
      groups: {
        ...photo.groups,
        [ids[2]]: { ...photo.groups[ids[2]], enabled: false },
      },
    };
    const pieces = playPieces(hidden, SIZE);
    expect(pieces).toHaveLength(3);
    expect(new Set(pieces?.[2].plan.draw.map(({ board }) => board))).toEqual(
      new Set([ids[1]]),
    );
  });

  it('is none where what is over a moving layer reads it', () => {
    const blended = stack({}, { values: {} });
    const own = blended.photo.steps.find(
      (step) =>
        step.groupId === blended.ids[1] && step.toolId === 'layer:board',
    );
    const mixed: PhotoDocument = {
      ...track(blended.photo, blended.ids[0]),
    };
    const multiplied = {
      ...mixed,
      steps: mixed.steps.map((step) =>
        step.id === own?.id
          ? { ...step, values: { ...step.values, blend: 'multiply' } }
          : step,
      ),
    };
    expect(playPieces(mixed, SIZE)).not.toBeNull();
    expect(playPieces(multiplied, SIZE)).toBeNull();
    // Under everything that moves it is in the still picture.
    const three = stack({}, {}, {});
    const middle = three.photo.steps.map((step) =>
      step.groupId === three.ids[1] && step.toolId === 'layer:board'
        ? { ...step, values: { ...step.values, blend: 'multiply' } }
        : step,
    );
    expect(
      playPieces(track({ ...three.photo, steps: middle }, three.ids[2]), SIZE),
    ).toHaveLength(2);
    const adjusted = stack({}, { toolId: 'layer:adjust' });
    expect(playPieces(track(adjusted.photo, adjusted.ids[0]), SIZE)).toBeNull();
    // An adjustment under what moves is no matter.
    const under = stack({ toolId: 'layer:adjust' }, {});
    expect(playPieces(track(under.photo, under.ids[1]), SIZE)).toHaveLength(2);
  });

  it('is none where something on a layer moves by itself', () => {
    const { photo, ids } = stack({}, {});
    const inner = photo.steps.find(
      (step) => step.groupId === ids[0] && step.toolId === 'layer:shape',
    );
    expect(playPieces(track(photo, inner?.id as string), SIZE)).toBeNull();
  });
});

describe('a piece at a moment', () => {
  const { photo, ids } = stack({}, {});
  let moved = track(photo, ids[1]);
  for (const [channel, value] of [
    ['x', 0.3],
    ['scale', 200],
    ['rotation', 90],
  ] as const) {
    moved = after(
      moved,
      setKey(moved, ids[1], channel, { t: 2, value: 0.0001 }),
    );
    moved = after(moved, setKey(moved, ids[1], channel, { t: 4, value }));
  }
  const moves = playPieces(moved, SIZE)?.[1].moves;

  it('is off before its clip, and fades in', () => {
    if (!moves) throw new Error('no piece');
    expect(pieceAt(moves, 0.5, 5, SIZE)).toBeNull();
    expect(pieceAt(moves, 1.25, 5, SIZE)?.alpha).toBeCloseTo(0.25);
  });

  it('lies where the video has the layer then', () => {
    if (!moves) throw new Error('no piece');
    const affine = pieceAt(moves, 4, 5, SIZE)?.affine;
    const at = timelineDocument(moved, 4, SIZE).steps.find(
      (step) => step.groupId === ids[1] && step.toolId === 'layer:shape',
    )?.values.placement as ReturnType<typeof box>;
    // The middle of the layer's box, laid: where the drawn one has its own.
    const middle = { x: 0.2 * SIZE.width, y: 0.4 * SIZE.height };
    if (!affine) throw new Error('not moved');
    const [x, y] = applyAffine(affine, middle.x, middle.y);
    expect(x).toBeCloseTo((at.x + at.width / 2) * SIZE.width, 0);
    expect(y).toBeCloseTo((at.y + at.height / 2) * SIZE.height, 0);
    expect(at.rotation).toBeCloseTo(90);
    expect(Math.hypot(affine[0], affine[1])).toBeCloseTo(2);
  });

  it('is covered by the color it fades with', () => {
    const colored = after(
      moved,
      setTrack(moved, ids[1], { fadeInColor: '#ffffff' }),
    );
    const own = timelineOf(colored)?.timeline.tracks[0];
    if (!moves || !own) throw new Error('no piece');
    expect(pieceAt({ ...moves, track: own }, 1.25, 5, SIZE)).toMatchObject({
      alpha: 1,
      cover: { color: '#ffffff', amount: 0.75 },
    });
  });
});

describe('layers about to be moved', () => {
  it('have a picture of their own before anything moves them', () => {
    const { photo, ids } = stack({}, {}, {});
    const pieces = playPieces(photo, SIZE, [ids[1]]);
    expect(pieces?.map(({ moves }) => moves?.id ?? null)).toEqual([
      null,
      ids[1],
      null,
    ]);
    // The same pictures as once it is: none is drawn again by the first move.
    const moved = after(
      photo,
      setKey(photo, ids[1], 'x', { t: 0, value: 0.1 }),
    );
    expect(playPieces(moved, SIZE)?.map(({ plan }) => plan)).toEqual(
      pieces?.map(({ plan }) => plan),
    );
  });
});

describe('frames made of the same pictures', () => {
  function animated() {
    const { photo, ids } = stack({}, {}, {});
    let now = after(photo, addFrame(photo));
    now = after(now, addFrame(now, { delay: 250 }));
    now = after(
      now,
      setFrame(now, 1, { changes: [{ id: ids[1], dx: 0.1, dy: -0.2 }] }),
    );
    now = after(
      now,
      setFrame(now, 2, {
        changes: [
          { id: ids[1], opacity: 40 },
          { id: ids[2], hidden: true },
        ],
      }),
    );
    return { photo: now, ids };
  }

  it('starts each frame when those before it are over', () => {
    const { photo } = animated();
    expect(frameStarts(photo)).toEqual([0, 0.5, 1, 1.25]);
    expect(frameStarts(EMPTY)).toBeNull();
  });

  it('draws once what no frame changes, and each that one does', () => {
    const { photo, ids } = animated();
    expect(
      framePieces(photo, SIZE)?.map(({ moves }) => moves?.id ?? null),
    ).toEqual([null, ids[1], ids[2]]);
  });

  it('has each layer in a frame as the frame itself has it', () => {
    const { photo, ids } = animated();
    const pieces = framePieces(photo, SIZE) ?? [];
    const stateOf = (id: string, index: number) => {
      const moves = pieces.find((piece) => piece.moves?.id === id)?.moves;
      if (!moves) throw new Error('not by itself');
      return { state: pieceInFrame(photo, moves, index, SIZE), box: moves.box };
    };
    const { state, box } = stateOf(ids[1], 1);
    const there = placedBounds(frameDocument(photo, 1), [ids[1]], SIZE);
    if (!state?.affine || !box || !there) throw new Error('not moved');
    const [x, y] = applyAffine(
      state.affine,
      box.x * SIZE.width,
      box.y * SIZE.height,
    );
    expect(x / SIZE.width).toBeCloseTo(there.x);
    expect(y / SIZE.height).toBeCloseTo(there.y);
    expect(stateOf(ids[1], 2).state?.alpha).toBeCloseTo(0.4);
    expect(stateOf(ids[2], 2).state).toBeNull();
    expect(stateOf(ids[2], 1).state?.alpha).toBe(1);
  });

  it('draws a layer only a frame shows', () => {
    const { photo, ids } = animated();
    const hidden = {
      ...photo,
      groups: {
        ...photo.groups,
        [ids[1]]: { ...photo.groups[ids[1]], enabled: false },
      },
    };
    const shown = after(
      hidden,
      setFrame(hidden, 0, { changes: [{ id: ids[1], hidden: false }] }),
    );
    const piece = framePieces(shown, SIZE)?.find(
      ({ moves }) => moves?.id === ids[1],
    );
    if (!piece?.moves) throw new Error('not drawn');
    expect(piece.plan.draw.length).toBeGreaterThan(0);
    expect(pieceInFrame(shown, piece.moves, 0, SIZE)).not.toBeNull();
    expect(pieceInFrame(shown, piece.moves, 1, SIZE)).toBeNull();
  });
});

describe('pieces for a video that is kept', () => {
  const video = SIZE;
  const timesOf = (photo: PhotoDocument, size = video) =>
    finePieces(photo, SIZE, size)?.map(({ times }) => times);
  /** The percentage a piece's picture is enlarged by before its layers are drawn. */
  const enlargedBy = (
    jobs: readonly { layers: readonly { kind: string; props: object }[] }[],
  ) =>
    jobs
      .flatMap(({ layers }) => layers)
      .filter(({ kind }) => kind === 'resize')
      .map(({ props }) => (props as { scale: number }).scale);

  it('have twice the pixels they are seen by, more where they come near', () => {
    const { photo, ids } = stack({}, {});
    const moved = after(
      photo,
      setKey(photo, ids[0], 'x', { t: 0, value: 0.1 }),
    );
    const near = after(
      moved,
      setKey(moved, ids[1], 'scale', { t: 1, value: 190 }),
    );
    expect(timesOf(near)).toEqual([2, 2, 4]);
    const pieces = finePieces(near, SIZE, video) ?? [];
    expect(pieces.map(({ plan }) => enlargedBy(plan.under))).toEqual([
      [200],
      [200],
      [400],
    ]);
    // They move as those played do.
    expect(pieces.map(({ moves }) => moves)).toEqual(
      playPieces(near, SIZE)?.map(({ moves }) => moves),
    );
  });

  it('are the picture’s own where the video is much smaller', () => {
    const { photo, ids } = stack({}, {});
    const moved = after(
      photo,
      setKey(photo, ids[0], 'x', { t: 0, value: 0.1 }),
    );
    expect(timesOf(moved, { width: 500, height: 250 })).toEqual([1, 1, 1]);
  });

  it('are drawn as they are with a layer that counts in pixels', () => {
    const { photo, ids } = stack(
      { toolId: 'layer:sharpen', values: { radius: 3 } },
      {},
    );
    const moved = after(
      photo,
      setKey(photo, ids[1], 'x', { t: 0, value: 0.1 }),
    );
    expect(new Set(timesOf(moved))).toEqual(new Set([1]));
  });
});

describe('a video on the timeline', () => {
  const film = () => {
    const edit = placeVideo(
      EMPTY,
      {
        videoId: 'file',
        stillId: 'still',
        video: { width: 320, height: 180, duration: 4 },
        frame: SIZE,
        name: 'Clip',
      },
      [],
    );
    const photo = after(EMPTY, edit);
    return { photo, stepId: edit?.result as string };
  };
  const withValues = (
    photo: PhotoDocument,
    stepId: string,
    values: Record<string, unknown>,
  ) => ({
    ...photo,
    steps: photo.steps.map((step) =>
      step.id === stepId
        ? { ...step, values: { ...step.values, ...values } }
        : step,
    ),
  });

  it('is its pictures in a box, what is over it drawn once', () => {
    const { photo, stepId } = film();
    const words = layered(photo, 'layer:shape');
    const pieces = playPieces(words.photo, SIZE);
    expect(pieces).toHaveLength(3);
    expect(pieces?.[1]).toMatchObject({
      film: { stepId, video: 'file', still: 'still', alpha: 1, isPlain: true },
      moves: { opacity: 100 },
    });
    expect(pieces?.[2].plan.draw.length).toBeGreaterThan(0);
  });

  it('is so turned, half shown and flipped, its own opacity with its layer’s', () => {
    const { photo, stepId } = film();
    const own = photo.steps.find((step) => step.id === stepId);
    const turned = withValues(photo, stepId, {
      opacity: 50,
      placement: {
        ...(own?.values.placement as object),
        rotation: 30,
        flipX: true,
      },
    });
    expect(playPieces(turned, SIZE)?.[1]).toMatchObject({
      film: { alpha: 0.5, placement: { rotation: 30, flipX: true } },
    });
  });

  it('has a look with a mask or a style, its layer drawn by the plan', () => {
    const { photo, stepId } = film();
    const board = photo.steps.find((step) => step.toolId === 'layer:board');
    for (const [id, values] of [
      [stepId, { mask: 'ellipse' }],
      [board?.id, { styleGlow: true }],
    ] as const) {
      const [, piece] =
        playPieces(withValues(photo, id as string, values), SIZE) ?? [];
      expect(piece.film).toMatchObject({ stepId, isPlain: false });
      expect(piece.plan.draw.map((job) => job.id)).toContain(stepId);
    }
  });

  it('is drawn whole where it is mixed with what is under it, or bent', () => {
    const { photo, stepId } = film();
    const own = photo.steps.find((step) => step.id === stepId);
    const board = photo.steps.find((step) => step.toolId === 'layer:board');
    const placement = {
      ...(own?.values.placement as object),
      corners: [0.1, 0, 0.9, 0.1, 1, 1, 0, 0.9],
    };
    for (const [id, values] of [
      [board?.id, { blend: 'multiply' }],
      [stepId, { placement }],
    ] as const) {
      expect(
        playPieces(withValues(photo, id as string, values), SIZE),
      ).toBeNull();
    }
  });
});
