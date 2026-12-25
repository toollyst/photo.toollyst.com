import { describe, expect, it } from 'vitest';
import {
  arcPath,
  arrowEnd,
  arrowTo,
  axesOf,
  farOf,
  heldIn,
  radiiOf,
  reachOf,
  ringTo,
  turnTo,
  withRadius,
  type Zone,
} from '../../src/features/canvas-handles/lib/place-geometry';

/* What a place under the pointer makes of a zone's, a way's and a turn's values. */

const BOX = { width: 600, height: 400 };
const ZONE: Zone = { x: 0.5, y: 0.5, angle: 30, sharp: 20, fade: 10 };

describe('a sharp zone', () => {
  it('counts across a band however far along it', () => {
    const { u, v } = axesOf(30);
    const at = { x: u.x * 170 + v.x * -45, y: u.y * 170 + v.y * -45 };
    expect(farOf(ZONE, at)).toBeCloseTo(45);
  });

  it('counts all round an ellipse the same', () => {
    const iris = { ...ZONE, stretch: 225 };
    const { along, across } = radiiOf(iris, 80);
    expect([along, across]).toEqual([120, 80 / 1.5]);
    const { u, v } = axesOf(30);
    for (const turn of [0, 1, 2, 4]) {
      const [a, b] = [Math.cos(turn) * along, Math.sin(turn) * across];
      const at = { x: u.x * a + v.x * b, y: u.y * a + v.y * b };
      expect(farOf(iris, at)).toBeCloseTo(80);
    }
  });

  it('has one radius pulled and the other as it was', () => {
    const iris = { ...ZONE, stretch: 100 };
    const wider = withRadius(iris, 'along', 160, BOX);
    const now = radiiOf({ ...iris, ...wider }, (wider.sharp / 100) * 400);
    expect(now.along).toBeCloseTo(160);
    expect(now.across).toBeCloseTo(80);
    // Four times as wide is the most there is: the other goes with it.
    const most = withRadius(iris, 'along', 400, BOX);
    expect(most.stretch).toBe(400);
    const far = radiiOf({ ...iris, ...most }, (most.sharp / 100) * 400);
    expect([far.along, far.across]).toEqual([400, 100]);
    // From nothing it opens in the shape it had.
    const open = withRadius(
      { ...ZONE, sharp: 0, stretch: 200 },
      'across',
      40,
      BOX,
    );
    expect(open.stretch).toBe(200);
  });
});

describe('a way', () => {
  it('goes to where its end is put, counterclockwise from the right', () => {
    const to = arrowTo({ x: 30, y: -40 }, BOX);
    expect(to.angle).toBeCloseTo(53.13);
    expect(to.length).toBeCloseTo(25);
    const { x, y } = arrowEnd(to.angle, to.length, BOX);
    expect([x, y].map(Math.round)).toEqual([30, -40]);
  });

  it('short, starts from how far it was, and ends where its grip is pulled', () => {
    // Its grip stands 36 off, its end 10.
    expect(reachOf(36, 10, 36)).toBe(10);
    expect(reachOf(72, 10, 36)).toBe(72);
    expect(reachOf(200, 10, 36)).toBe(200);
    expect(reachOf(18, 10, 36)).toBe(5);
    expect(reachOf(0, 10, 36)).toBe(0);
    let last = -1;
    for (let to = 0; to < 100; to++) {
      const reach = reachOf(to, 10, 36);
      expect(reach).toBeGreaterThan(last);
      expect(reach - last).toBeLessThan(2);
      last = reach;
    }
    // As long as its grip stands off, or longer: it is its end.
    expect(reachOf(40, 36, 36)).toBe(40);
    expect(reachOf(12, 80, 36)).toBe(12);
  });
});

describe('a turn', () => {
  it('ends its arc where it is pulled, and no further than all round', () => {
    expect(turnTo({ x: 0, y: -10 })).toBe(1);
    expect(turnTo({ x: 10, y: 0 })).toBeCloseTo(180);
    expect(turnTo({ x: 0, y: 10 })).toBeCloseTo(360);
    expect(turnTo({ x: -2, y: 10 })).toBe(360);
    expect(turnTo({ x: -2, y: -10 })).toBe(1);
  });

  it('is drawn all the way round too', () => {
    expect(arcPath(0, 1, 10)).toMatch(
      /^M 0 -10 A 10 10 0 0 1 .+ A 10 10 0 0 1 /,
    );
  });
});

describe('a pin’s ring', () => {
  it('goes round from up and doesn’t jump over it', () => {
    expect(ringTo({ x: 10, y: 0 }, 0)).toBeCloseTo(25);
    expect(ringTo({ x: 0, y: 10 }, 40)).toBeCloseTo(50);
    expect(ringTo({ x: 1, y: -10 }, 95)).toBe(100);
    expect(ringTo({ x: -1, y: -10 }, 3)).toBe(0);
  });
});

describe('a handle of what is off the stage', () => {
  const room = { left: -20, top: 0, right: 500, bottom: 300 };

  it('is at its nearest side, to be pulled back', () => {
    expect(heldIn({ x: 900, y: 150 }, room, 16)).toEqual({ x: 484, y: 150 });
    expect(heldIn({ x: -90, y: -5 }, room, 16)).toEqual({ x: -4, y: 16 });
    expect(heldIn({ x: 100, y: 100 }, room, 16)).toEqual({ x: 100, y: 100 });
  });
});
