import {
  type ImageSizePlan,
  type ImageSizing,
  imageSizing,
  isStepOn,
  type PhotoDocument,
  type PrintCheck,
  printCheck,
  withoutSizing,
} from '@photo/doc';
import { type Photo, photoOrigin } from '@photo/editor';
import { editableSize, type Size } from '@photo/engine';

/** Whether this device edits a picture this large as it is. */
export function fits(size: Size): boolean {
  const kept = editableSize(size);
  return kept.width === size.width && kept.height === size.height;
}

/** The canvas steps that put other photos on the bottom. */
const PICTURES: readonly string[] = ['layer:collage', 'layer:panorama'];

/**
 * Whether what is enlarged is a canvas this app made (a new canvas, a
 * drawing or a Photoshop file opened), one color or clear: the model is
 * given the bottom alone, so it would have nothing to bring back.
 */
export const isBlankBottom = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  origin: string | undefined,
): boolean =>
  origin === 'canvas' &&
  !withoutSizing(photo).steps.some(
    (step) => PICTURES.includes(step.toolId) && isStepOn(photo, step),
  );

export const blankBottom = (photo: Photo) =>
  isBlankBottom(photo, photoOrigin(photo.id)?.kind);

/** The photo's size as the screen opens it: never the model on a blank bottom. */
export function sizingOf(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  original: Size,
  blank: boolean,
): ImageSizing {
  const sizing = imageSizing(photo, original);
  return blank ? { ...sizing, ai: false } : sizing;
}

/** The paper chosen: one by name, one typed, or none. */
export type Paper = {
  name: string;
  width: number;
  height: number;
  unit: 'mm' | 'cm' | 'in';
};

export const NO_PAPER = '';
export const TYPED_PAPER = 'typed';

/** How the finished picture prints on the paper; null with none, or no size typed. */
export function printOf(size: Size, paper: Paper): PrintCheck | null {
  const { name, width, height, unit } = paper;
  if (name === NO_PAPER || !size.width || !size.height) return null;
  return printCheck(
    size,
    name === TYPED_PAPER ? `${width}x${height}${unit}` : name,
  );
}

/** A size's sides as the fields show them; NaN for one with nothing to show. */
export function shownSize(
  { size }: ImageSizing,
  plan: ImageSizePlan,
  original: Size,
): { width: number; height: number; scale: number } {
  const known = plan.problem !== 'empty';
  const { width, height } = known
    ? plan.size
    : { width: Number.NaN, height: Number.NaN };
  const across = (width / original.width) * 100;
  const down = (height / original.height) * 100;
  const percent = (n: number) => Math.round(n * 100) / 100;
  return {
    width: Math.round(
      size.by === 'width' || size.by === 'free' ? size.width : width,
    ),
    height: Math.round(
      size.by === 'height' || size.by === 'free' ? size.height : height,
    ),
    // Let go, the two sides may have no one percentage.
    scale:
      size.by === 'scale'
        ? percent(size.scale)
        : size.by === 'free' && percent(across) !== percent(down)
          ? Number.NaN
          : percent(across),
  };
}
