import type { Step } from '@photo/doc';
import { blurByDepth, stopFinding, useFinding } from '@photo/editor';

import { methodOf } from '../../../shared/model/stage/blur';
import { write } from './write';

/**
 * Blurs another way: its place and how strong it is go on where the ways
 * share them. By depth takes a model: the layer stays as it is until that
 * is on this device and what is in focus is found.
 */
export function pickMethod(photoId: string, step: Step, method: string) {
  if (useFinding.getState().now?.thing === 'blur-depth') stopFinding();
  if (method === methodOf(step)) return;
  if (method === 'depth') {
    void blurByDepth(photoId, step.id);
    return;
  }
  write(photoId, step.id, 'layer.method', method);
}
