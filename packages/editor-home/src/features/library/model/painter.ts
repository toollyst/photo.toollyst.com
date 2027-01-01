import {
  type ColorLabel,
  type Flag,
  type InfoChange,
  isHand,
} from '@photo/doc';
import {
  collectPhotos,
  noteKeywords,
  translate,
  useCollectionsStore,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { kept } from '../../../shared/model/marks';
import { changedWords, say } from '../../../shared/model/say';

/*
 * Lightroom's Painter: one thing said of photos, put on each that is
 * pressed or dragged over; with ⌥ it comes off. A stroke is one change,
 * with one Undo.
 */

export type Paint =
  | { kind: 'keywords'; text: string }
  | { kind: 'rating'; rating: number }
  | { kind: 'flag'; flag: Flag }
  | { kind: 'label'; label: ColorLabel }
  | { kind: 'collection'; id: string };

type State = {
  on: boolean;
  paint: Paint;
  /** The photos the stroke went over so far. */
  stroke: ReadonlySet<string>;
  /** Whether it takes off. */
  off: boolean;
};

export const usePainter = create<State>()(() => ({
  on: false,
  paint: { kind: 'keywords', text: '' },
  stroke: new Set(),
  off: false,
}));

const { getState: now, setState: set } = usePainter;

export const showPainter = (on: boolean) =>
  set({ on, stroke: new Set(), off: false });

export const setPaint = (paint: Paint) => set({ paint });

export const wordsOf = (text: string) =>
  text
    .split(/[,;]/)
    .map((each) => each.trim())
    .filter(Boolean);

/** Whether there is anything to paint with. */
export const canPaint = (paint: Paint) =>
  paint.kind === 'keywords'
    ? wordsOf(paint.text).length > 0
    : paint.kind !== 'collection' || !!paint.id;

/** What it says of a photo, or takes off it; null: it goes in a collection. */
function changeOf(paint: Paint, off: boolean): InfoChange | null {
  switch (paint.kind) {
    case 'keywords': {
      const words = wordsOf(paint.text);
      return off ? { removeKeywords: words } : { addKeywords: words };
    }
    case 'rating':
      return { rating: off ? 0 : paint.rating };
    case 'flag':
      return { flag: off ? null : paint.flag };
    case 'label':
      return { label: off ? null : paint.label };
    default:
      return null;
  }
}

/** The stroke goes over a photo. */
export function paintOver(id: string, off: boolean) {
  const { stroke, paint } = now();
  if (!canPaint(paint) || stroke.has(id)) return;
  set({ stroke: new Set([...stroke, id]), off: stroke.size ? now().off : off });
}

/** The stroke ends: what it went over is changed. */
export async function endStroke() {
  const { stroke, paint, off } = now();
  if (!stroke.size) return;
  const ids = [...stroke];
  set({ stroke: new Set() });
  const change = changeOf(paint, off);
  if (change) {
    if (paint.kind === 'keywords' && !off) noteKeywords(wordsOf(paint.text));
    await say(ids, change, changedWords(ids.length));
    return;
  }
  if (paint.kind !== 'collection') return;
  const collection = useCollectionsStore
    .getState()
    .collections?.find(({ id }) => id === paint.id);
  if (!collection || !isHand(collection)) return;
  // Those that weren't so already: what Undo puts back.
  const moved = ids.filter((id) => collection.works.includes(id) === off);
  if (!moved.length) return;
  let did = false;
  await kept(
    collectPhotos(paint.id, moved, off).then((done) => {
      did = done;
    }),
  );
  if (!did) return;
  const notice = toast.add({
    type: 'success',
    title: changedWords(moved.length),
    actionProps: {
      children: translate('Undo'),
      onClick: () => {
        toast.close(notice);
        void kept(collectPhotos(paint.id, moved, !off));
      },
    },
  });
}
