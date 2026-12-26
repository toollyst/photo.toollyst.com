'use client';

import {
  type Photo,
  pictureAfter,
  toolOf,
  useHeldTool,
  usePhotoStore,
} from '@photo/editor';
import { renderEngine, type SpotsView } from '@photo/engine';
import { useEffect, useRef } from 'react';

import { useRetouch } from '../model/settings';

/** The long side the photo is looked at in, whatever the zoom: finer, a camera's noise hides the dust. */
const SIDE = 2048;

/** Whether the photo's spots are shown in its place: while a tool that mends it is in hand. */
export function useSpotsShown(photoId: string): boolean {
  const spots = useRetouch((s) => s.spots);
  const held = useHeldTool(photoId);
  return spots && toolOf(held)?.group === 'retouch';
}

/** The photo's dust and specks, black on white, over the photo; put down with the tool. */
export function SpotsOver({ photo }: { photo: Photo }) {
  const shown = useSpotsShown(photo.id);
  const held = useHeldTool(photo.id);
  const mends = toolOf(held)?.group === 'retouch';
  useEffect(() => {
    if (!mends) useRetouch.setState({ spots: false });
  }, [mends]);
  return shown ? <Spots photo={photo} /> : null;
}

function Spots({ photo }: { photo: Photo }) {
  const { id, source } = photo;
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<SpotsView | null>(null);
  const sensitivity = useRetouch((s) => s.sensitivity);
  const last = photo.steps.at(-1)?.id ?? 'source';
  // Its first, smaller picture will do.
  const chain = usePhotoStore((s) => {
    const now = pictureAfter(id, last, s);
    return now && `${now.preview ? 'preview ' : ''}${now.chain}`;
  });

  useEffect(() => {
    view.current = renderEngine.spotsView((picture) => {
      const element = canvas.current;
      const context = element?.getContext('2d');
      if (!element || !context) return picture.close();
      if (
        element.width !== picture.width ||
        element.height !== picture.height
      ) {
        element.width = picture.width;
        element.height = picture.height;
      }
      context.drawImage(picture, 0, 0);
      picture.close();
      element.dataset.spots = 'shown';
    });
    return () => {
      view.current?.close();
      view.current = null;
    };
  }, []);
  useEffect(() => {
    if (!chain) return;
    let gone = false;
    void renderEngine.open(id, source.blob);
    renderEngine.frame(id, last, { maxSide: SIDE, preview: true }).then(
      (picture) => {
        if (gone) picture.close();
        else {
          view.current?.look(useRetouch.getState().sensitivity, picture);
        }
      },
      // Not drawn yet: its picture asks again.
      () => {},
    );
    return () => {
      gone = true;
    };
  }, [id, source, last, chain]);
  useEffect(() => view.current?.look(sensitivity), [sensitivity]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <canvas ref={canvas} data-spots="coming" className="size-full bg-white" />
    </div>
  );
}
