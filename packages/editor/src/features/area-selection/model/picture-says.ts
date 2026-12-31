import { askMask, askNow } from '@photo/doc';
import {
  type AreaAsk,
  type KeptAnswer,
  type Person,
  renderEngine,
  stableStringify,
} from '@photo/engine';

import { areaAnswer, usePhotoStore } from '../../../entities/photo';
import { useTools } from '../../../shared/tools';
import { onWorked, runs } from './find';
import { aimedPhoto, maskHeld, useMaskHold } from './mask-hold';
import { lookInOf } from './mask-look';
import { shownFrameOf } from './shown-picture';
import { itemsOf, type Thing } from './things';

/*
 * What a photo's picture says of itself while a tool that finds things in
 * it is in hand: its people, its depths, its pixels, or only that it was
 * looked at, so a thing at a point is told soon. Read once a picture, off
 * the window, and kept by the selection worker to paint from; read again
 * when the photo has changed and rests. The render worker remembers what a
 * model said, so a pick after it asks nothing of the model again.
 */

/** What is read, by what the tool finds. */
const READS = {
  people: 'people',
  depth: 'depth',
  color: 'pixels',
  object: 'things',
} as const satisfies Partial<Record<Thing, AreaAsk['kind']>>;

export type ReadThing = keyof typeof READS;

export type PictureRead = {
  state: 'reading' | 'there' | 'failed';
  /** Told apart, the leftmost first. */
  people: readonly Person[];
};

const READING: PictureRead = { state: 'reading', people: [] };

/** An ask of what the tool looks at: all that shows, or, for a mask, what its parts are looked for in. */
const askJob = (photoId: string, ask: AreaAsk) => {
  const photo = usePhotoStore.getState().photos[photoId];
  const hold = maskHeld(photoId);
  if (!photo) return null;
  return hold
    ? askMask(photo, hold.id, ask, lookInOf(photo, hold.id) ?? 'under')
    : askNow(photo, ask);
};

/** The picture that is asked, by name. */
export function askedName(photoId: string): string {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  const hold = maskHeld(photoId);
  if (!photo) return '';
  const { key, version } = shownFrameOf(aimedPhoto(photo), results[photoId]);
  // What a layer draws itself changes with it, not with what is under it, nor with its mask.
  const own = hold && lookInOf(photo, hold.id) === 'layer';
  const look = own && askJob(photoId, { kind: 'pixels' })?.look;
  return `${key} ${version}${look ? ` ${stableStringify(look)}` : ''}`;
}

export class PictureSays {
  now: PictureRead = READING;
  /** To paint from; null when nothing is there, or nothing of it is kept (`object`). */
  kept: KeptAnswer | null = null;
  /** The picture it is of, or that is being read. */
  private of = '';
  private closed = false;
  private readonly stops: (() => void)[];
  private readonly waiting = new Set<(there: boolean) => void>();

  /** `changed` hears each change of `now`. */
  constructor(
    readonly photoId: string,
    readonly thing: ReadThing,
    private readonly changed: () => void,
  ) {
    this.stops = [
      usePhotoStore.subscribe((state, before) => {
        if (
          state.photos[photoId] !== before.photos[photoId] ||
          state.results[photoId] !== before.results[photoId] ||
          state.computing[photoId] !== before.computing[photoId]
        ) {
          this.look();
        }
      }),
      useTools.subscribe((state, before) => {
        if (state.following !== before.following) this.look();
      }),
      useMaskHold.subscribe(() => this.look()),
      // Its model works again, for what was pressed: for what is painted too.
      onWorked((on, of) => {
        if (on === photoId && of === thing && this.now.state === 'failed') {
          this.again();
        }
      }),
      renderEngine.selections.whenPaintLost(() => {
        this.kept = null;
        this.of = '';
        this.look();
      }),
    ];
    this.look();
  }

  /** Whether it is read, once that is known; false when it can't be. */
  there(): Promise<boolean> {
    if (this.now.state !== 'reading') {
      return Promise.resolve(this.now.state === 'there');
    }
    return new Promise((resolve) => this.waiting.add(resolve));
  }

  /** Which person, or how far, at a point (0–1); null when nothing is. */
  async told(x: number, y: number): Promise<number | null> {
    if (!(await this.there()) || !this.kept) return null;
    return renderEngine.selections.told(this.kept, x, y);
  }

  /** Reads it again after it failed. */
  again() {
    this.of = '';
    this.look();
  }

  close() {
    this.closed = true;
    for (const stop of this.stops) stop();
    this.letGo();
    this.tell({ state: 'failed', people: [] });
  }

  private letGo() {
    if (this.kept) renderEngine.selections.letAnswerGo(this.kept);
    this.kept = null;
  }

  private tell(now: PictureRead) {
    this.now = now;
    if (now.state !== 'reading') {
      for (const each of this.waiting) each(now.state === 'there');
      this.waiting.clear();
    }
    if (!this.closed) this.changed();
  }

  /** Reads the picture there is now, unless that is read, or is still being made. */
  private look() {
    const { photoId, thing } = this;
    const { photos, computing } = usePhotoStore.getState();
    if (this.closed || !photos[photoId]) return;
    // Its pixels are on their way, or change under the hand still.
    if (computing[photoId] || useTools.getState().following) return;
    const of = askedName(photoId);
    if (of === this.of) return;
    this.of = of;
    this.letGo();
    if (this.now.state !== 'reading') this.tell(READING);
    const job = askJob(photoId, { kind: READS[thing] });
    if (!job) return;
    const reading = areaAnswer(photoId, job);
    runs(reading, `${photoId} ${itemsOf(thing)}`).then(
      (answer) => {
        if (this.closed || this.of !== of) return;
        const people =
          answer.kind === 'people' ? [...answer.people.persons] : [];
        if (
          answer.kind === 'people' ||
          answer.kind === 'depth' ||
          answer.kind === 'pixels'
        ) {
          this.kept = renderEngine.selections.keepAnswer(answer);
        }
        this.tell({ state: 'there', people });
      },
      (error: unknown) => {
        if (this.closed || this.of !== of) return;
        console.warn(error);
        this.tell({ state: 'failed', people: [] });
      },
    );
  }
}

/** What is at a point (0–1) only passed on the way to a press: the thing there, kept to paint; null when nothing is. */
export async function passObject(
  photoId: string,
  at: { x: number; y: number },
): Promise<KeptAnswer | null> {
  const job = askJob(photoId, { kind: 'object', at });
  if (!job) return null;
  const answer = await areaAnswer(photoId, job, { passing: true });
  if (answer.kind !== 'object' || !answer.answers.takes.length) return null;
  return renderEngine.selections.keepAnswer(answer);
}
