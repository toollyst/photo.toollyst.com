import {
  editStepProps,
  type PaintedPattern,
  type PhotoDocument,
  patternOn,
  patternPainted,
  type Step,
} from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import { create } from 'zustand';

import type { Brushing } from '../../../shared/lib/stage/hand-stroke';

/** The tool's id. */
export const PATTERN_BRUSH = 'pattern-brush';

type Settings = Brushing & {
  pattern: PaintedPattern;
  /** What the pattern's lines change: the next strokes, or the layer painted last. */
  scope: 'next' | 'this';
  /** One pattern goes on through every stroke; off, each begins it anew. */
  aligned: boolean;
  /** What is painted is taken back. */
  back: boolean;
  /** ⌥ is held: taking back is painting, and the other way round. */
  turned: boolean;
};

export const usePatternBrush = create<Settings>(() => ({
  soft: 0,
  cover: 100,
  flow: 100,
  pattern: {
    fillPattern: 'dots',
    fillPatternArt: '',
    fill: '#000000',
    fillPatternBackground: 'transparent',
    fillPatternSize: 5,
  },
  scope: 'next',
  aligned: true,
  back: false,
  turned: false,
}));

export const takesBack = ({
  back,
  turned,
}: Pick<Settings, 'back' | 'turned'>): boolean => back !== turned;

/** The layer the pattern's lines change; null while they are of the next strokes. */
export const changedLayer = (
  photo: PhotoDocument,
  scope: Settings['scope'],
): Step | null => (scope === 'this' ? patternPainted(photo) : null);

/** The pattern the lines say. */
export function usePattern(photo: Photo): PaintedPattern {
  const { scope, pattern } = usePatternBrush();
  const layer = changedLayer(photo, scope);
  return layer ? { ...pattern, ...patternOn(layer) } : pattern;
}

/** Changes the pattern of the next strokes, and of the layer too while the lines are of it: the strokes after go on with it. */
export function setPattern(photoId: string, set: PaintedPattern) {
  const photo = usePhotoStore.getState().photos[photoId];
  const { scope, pattern } = usePatternBrush.getState();
  const layer = photo && changedLayer(photo, scope);
  usePatternBrush.setState({
    pattern: { ...pattern, ...(layer ? patternOn(layer) : {}), ...set },
  });
  if (!layer) return;
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = editStepProps(
      now,
      layer.id,
      Object.entries(set).map(([key, value]) => [`layer.${key}`, value]),
    );
    // All a slider goes through is one undo.
    const key = `pattern ${Object.keys(set).join(' ')} ${layer.id}`;
    return edit && { ...edit, key, live: true };
  });
}

/** The tool is taken: it goes on with the painted pattern that is selected. */
export function takePatternBrush(photoId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  const layer = photo && patternPainted(photo);
  usePatternBrush.setState(({ pattern }) => ({
    back: false,
    scope: 'next',
    pattern: layer ? { ...pattern, ...patternOn(layer) } : pattern,
  }));
}
