import { expect, it } from 'vitest';

import { SpotsView } from '../../../src/render/models/spots-view';
import type { SpotsRequest } from '../../../src/spots-worker/protocol';

/* The view of a photo's spots: one worked out at a time, the last asked for next. */

class Desk {
  asked: SpotsRequest[] = [];
  ended = false;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  postMessage(request: SpotsRequest) {
    this.asked.push(request);
  }
  terminate() {
    this.ended = true;
  }
  answer() {
    const { id, sensitivity } = this.asked.at(-1) as SpotsRequest;
    this.onmessage?.({ data: { id, view: { sensitivity } } });
  }
}

const picture = () => ({ close() {} }) as ImageBitmap;

it('works out one at a time, and of those asked for meanwhile the last', () => {
  const desks: Desk[] = [];
  const shown: unknown[] = [];
  const view = new SpotsView(
    () => {
      const desk = new Desk();
      desks.push(desk);
      return desk as unknown as Worker;
    },
    (each) => shown.push(each),
  );
  // Nothing to look at yet: no worker is started for it.
  view.look(40);
  expect(desks).toHaveLength(0);
  view.look(50, picture());
  view.look(60);
  view.look(70);
  const [desk] = desks;
  expect(desk.asked).toHaveLength(1);
  desk.answer();
  expect(desk.asked).toHaveLength(2);
  expect(desk.asked[1]).toMatchObject({ sensitivity: 70 });
  expect('picture' in desk.asked[1]).toBe(false);
  desk.answer();
  expect(shown).toEqual([{ sensitivity: 50 }, { sensitivity: 70 }]);
  view.close();
  expect(desk.ended).toBe(true);
  view.look(50, picture());
  expect(desks).toHaveLength(2);
});
