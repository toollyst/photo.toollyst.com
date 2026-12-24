import { heldTool, useTools } from '@photo/editor';
import { useEffect, useLayoutEffect } from 'react';

import { useBeginner } from '../../../shared/model/beginner';
import {
  columnWidth,
  forgetShut,
  useColumn,
} from '../../../shared/model/column';

/**
 * The room the column takes, for what lies over the editor (the AI's scene
 * stays off it): `--editor-column` on the page, and `--editor-strip` for the
 * open photos' under it. `windowWidth` is null while
 * the column doesn't show. What rose over the dock in another layout goes
 * as the column comes.
 */
export function useColumnRoom(windowWidth: number | null, strip: boolean) {
  const kept = useColumn((s) => s.width);
  const width = windowWidth === null ? 0 : columnWidth(kept, windowWidth);
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--editor-column', `${width}px`);
    style.setProperty('--editor-strip', strip ? '72px' : '0px');
    return () => {
      style.removeProperty('--editor-column');
      style.removeProperty('--editor-strip');
    };
  }, [width, strip]);
  const there = windowWidth !== null;
  useEffect(() => {
    if (!there) return;
    useBeginner.setState({
      adjusting: false,
      cutting: false,
      settings: false,
    });
  }, [there]);
}

/** Another tool in hand on the photo: what the column was folded on is over. */
export function useForgetShut(photoId: string) {
  useEffect(
    () =>
      useTools.subscribe(() => {
        forgetShut(heldTool(photoId));
      }),
    [photoId],
  );
}
