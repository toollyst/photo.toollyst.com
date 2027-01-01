import {
  bakeFlow,
  type Element,
  elementAlone,
  elementOf,
  type PhotoDocument,
  settle,
} from '@photo/doc';

import { msg, translate } from '../../../shared/i18n';
import type { Photo } from '../model/types';
import { layerFrame } from './frame';
import { photoPorts } from './ports';
import { renderDocument, renderSvgPieces } from './render-steps';

/*
 * Layers taken off a photo whole, to go on another: into the library, or
 * copied.
 */

export const NOTHING_TO_KEEP = msg('There is nothing on it to keep.');
const WHY = {
  nothing: NOTHING_TO_KEEP,
  others: msg(
    'It is drawn from another layer. Keep that one with it, or make it pixels first.',
  ),
};

/** The layers as an element, pictures of other open photos on them made pixels. Throws, saying why, when they can't be one. */
export async function elementFrom(
  photo: Photo,
  ids: readonly string[],
  name: string,
): Promise<Element> {
  const frame = layerFrame(photo);
  let document: PhotoDocument = photo;
  const named = new Map(ids.map((id) => [id, id]));
  for (;;) {
    const made = elementOf(document, [...named.values()], name, frame);
    if (!('problem' in made)) return made;
    if (made.problem !== 'photos')
      throw new Error(translate(WHY[made.problem]));
    for (const id of made.steps) {
      const flow = await bakeFlow(
        document,
        { kind: 'rasterize', id },
        photoPorts(photo.id, { document }),
      );
      const edit = 'make' in flow ? flow.make(document, []) : null;
      if (!edit) throw new Error(translate(WHY.nothing));
      document = settle(document, edit);
      for (const [asked, now] of named)
        if (now === id) named.set(asked, edit.result);
    }
  }
}

async function clear({ width, height }: { width: number; height: number }) {
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext('2d');
  return canvas.convertToBlob({ type: 'image/png' });
}

let runs = 0;

/** What an element looks like on nothing, `side` px on its longer side at most. */
export async function elementPicture(
  element: Element,
  side: number,
): Promise<Blob> {
  const { size, ...document } = elementAlone(element, side);
  runs += 1;
  return renderDocument(`element:${runs}`, await clear(size), document);
}

/** An element as an SVG drawing of its own size on its picture: vectors where they can be. */
export async function elementSvg(element: Element): Promise<string> {
  const { size, ...document } = elementAlone(element, Number.POSITIVE_INFINITY);
  runs += 1;
  const [page] = await renderSvgPieces(
    `element:${runs}`,
    await clear(size),
    document,
    {},
  );
  return page.text();
}
