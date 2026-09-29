import {
  type AnyTool,
  layerKindOf,
  layerSpecs,
  layerTool,
} from '@photo/engine';
import { LayersIcon } from 'lucide-react';

import { addBorder } from './add-border';
import { adjustColors } from './adjust-colors';
import { circleCrop } from './circle-crop';
import { compressImage } from './compress-image';
import { compressToSize } from './compress-to-size';
import { convertImage } from './convert-image';
import { cropImage } from './crop-image';
import { noCrop } from './no-crop';
import { resizeImage } from './resize-image';
import { rotateFlip } from './rotate-flip';
import { roundCorners } from './round-corners';
import { socialMediaSize } from './social-media-size';

/**
 * Every tool, in library order. A tool is a folder with one `defineTool` call:
 * a request form over engine layers. To add one, create `<slug>/index.ts` and
 * list it here. To remove one, delete both.
 */
export const tools: readonly AnyTool[] = [
  compressImage,
  compressToSize,
  resizeImage,
  cropImage,
  socialMediaSize,
  rotateFlip,
  convertImage,
  adjustColors,
  addBorder,
  roundCorners,
  circleCrop,
  noCrop,
];

/** Every engine layer as a raw tool. Lab mode only. */
export const labTools: readonly AnyTool[] = Object.keys(layerSpecs).flatMap(
  (kind) => layerTool(kind, LayersIcon) ?? [],
);

export function getTool(id: string): AnyTool | undefined {
  const kind = layerKindOf(id);
  if (kind) return layerTool(kind, LayersIcon);
  return tools.find((tool) => tool.id === id);
}

export const getToolBySlug = (slug: string): AnyTool | undefined =>
  tools.find((tool) => tool.slug === slug);
