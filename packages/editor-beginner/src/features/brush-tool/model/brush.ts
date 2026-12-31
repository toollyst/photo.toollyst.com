import { brushAssets, brushesOf, brushOnPhoto } from '@photo/doc';
import {
  assetBlob,
  type BrushWhole,
  layerFrame,
  ownBrush,
  usePhotoStore,
} from '@photo/editor';
import {
  type Brush,
  readTipFile,
  renderEngine,
  type Size,
  type Stroke,
  type Tip,
  tipAssets,
} from '@photo/engine';
import { type OurBrush, ourBrush } from '@photo/engine-tools';
import { create } from 'zustand';

import type { Way } from '../../../shared/lib/stage/hand-stroke';
import { likeNow } from '../../../shared/model/tools/like';
import { pxBrush, setPxBrush } from '../../../shared/model/tools/px-brush';
import { symmetryNow } from './symmetry';

export const BRUSH = 'brush';

/** Which brush it is: ours, the person's own, or one the photo has. */
export type BrushKey = `${'ours' | 'own' | 'photo'}:${string}`;

export const keyOf = (from: 'ours' | 'own' | 'photo', id: string): BrushKey =>
  `${from}:${id}`;

type Files = Readonly<Record<string, Blob>>;

type State = {
  key: BrushKey;
  /** As it paints now: its own settings, and what was changed of them since it was picked. */
  brush: Brush;
  /** As it was picked. */
  picked: Brush;
  /** What its tips and texture are, where they are pictures. */
  files: Files;
  /** It takes paint away. */
  erase: boolean;
  /** How much of the hand's shaking is taken out, 0–100. */
  steady: number;
};

const FIRST = ourBrush('round') as OurBrush;

/** The brush in hand, the same on every photo, for this visit. */
export const useBrushInHand = create<State>(() => ({
  key: keyOf('ours', FIRST.id),
  brush: FIRST.brush,
  picked: FIRST.brush,
  files: {},
  erase: false,
  steady: 10,
}));

export const changeBrush = (change: Partial<Brush>) =>
  useBrushInHand.setState(({ brush }) => {
    const next = { ...brush, ...change };
    for (const key of Object.keys(change) as (keyof Brush)[]) {
      if (change[key] === undefined) delete next[key];
    }
    return { brush: next };
  });

/** Put back as it was picked. */
export const resetBrush = () =>
  useBrushInHand.setState(({ picked }) => ({ brush: picked }));

/** What the options show: the brush, all there are, or all of the one in hand; so until the tool is put down. */
export const useBrushScreen = create<{ screen: 'brush' | 'list' | 'edit' }>(
  () => ({ screen: 'brush' }),
);

/** How wide each was when another was taken. */
const sizes = new Map<BrushKey, number>();

const tips = new Map<string, Tip>();

/** The pictures a brush is made of, read once. */
export async function tipsOf(
  brush: Brush,
  files: Files,
): Promise<Record<string, Tip>> {
  const out: Record<string, Tip> = {};
  for (const id of tipAssets([{ erase: false, size: 1, points: [], brush }])) {
    const known = tips.get(id);
    const file = files[id] ?? assetBlob(id);
    const tip = known ?? (file && (await readTipFile(file)));
    if (!tip) continue;
    tips.set(id, tip);
    out[id] = tip;
  }
  return out;
}

/** The last asked for: one that is read slowly doesn't take the place of one picked after it. */
let asked = 0;

/** Takes a brush, as wide as it was last, or as it is made for. */
async function take(
  photoId: string,
  key: BrushKey,
  brush: Brush,
  files: Files,
  size: (short: number) => number,
) {
  const mine = ++asked;
  for (const [id, tip] of Object.entries(await tipsOf(brush, files))) {
    renderEngine.brush.tip(id, tip);
  }
  if (mine !== asked) return;
  const photo = usePhotoStore.getState().photos[photoId];
  if (photo) {
    const { width, height } = layerFrame(photo);
    const short = Math.min(width, height);
    sizes.set(useBrushInHand.getState().key, pxBrush(BRUSH, short));
    setPxBrush(BRUSH, sizes.get(key) ?? size(short));
  }
  useBrushInHand.setState({ key, brush, picked: brush, files });
}

export function takeOurs(photoId: string, { id, brush, size }: OurBrush) {
  return take(
    photoId,
    keyOf('ours', id),
    brush,
    {},
    (short) => (size / 100) * short,
  );
}

const madeFor = (brush: Brush) => (short: number) =>
  brush.madeSize ?? short * 0.03;

export async function takeOwn(photoId: string, id: string) {
  const own = await ownBrush(id);
  if (own) await takeWhole(photoId, own);
}

export const takeWhole = (photoId: string, { id, brush, files }: BrushWhole) =>
  take(photoId, keyOf('own', id), brush, files, madeFor(brush));

/** One the photo has: of a file it came from, or an agent's. */
export async function takePhotos(photoId: string, id: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  const kept = photo && brushesOf(photo).find((each) => each.id === id);
  if (!kept) return;
  const { style } = kept;
  await take(photoId, keyOf('photo', id), style, {}, madeFor(style));
}

/** To where a pixel of the largest photo is told, as strokes are kept. */
const share = (value: number) => Math.round(value * 1e6) / 1e6;
const hundredth = (value: number) => Math.round(value * 1e4) / 1e4;

/** A hand's way as a stroke of the brush in hand, `px` wide. */
export function strokeOfWay(
  { points, pressed, leans }: Way,
  px: number,
  frame: Size,
  color: string,
  { brush, erase } = useBrushInHand.getState(),
): Stroke {
  const short = Math.min(frame.width, frame.height);
  const symmetry = symmetryNow();
  return {
    erase,
    size: (100 * px) / short,
    points: points.flatMap(({ x, y }) => [
      share(x / frame.width),
      share(y / frame.height),
    ]),
    color,
    ...(symmetry ? { symmetry } : {}),
    ...(pressed ? { pressure: pressed.map(hundredth) } : {}),
    ...(leans && brush.tilt
      ? { tilt: leans.flatMap(({ x, y }) => [hundredth(x), hundredth(y)]) }
      : {}),
    // A mixer brush takes what is there with it, whatever its color.
    ...(brush.mixer && !erase ? {} : likeNow('brush')),
    brush: brushOnPhoto(brush, short),
  };
}

/** The files a stroke brings to its photo: its brush's pictures, where that hasn't them. */
export function filesOfStroke({ brush }: Stroke): Record<string, Blob> {
  const { files } = useBrushInHand.getState();
  return Object.fromEntries(
    (brush ? brushAssets(brush) : []).flatMap((id) =>
      files[id] ? [[id, files[id]]] : [],
    ),
  );
}
