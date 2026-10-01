/*
 * Drag payloads for the Steps list. Browsers hide dataTransfer data during
 * dragover, so the active payload is kept here while a drag is in progress.
 */

import type { FormValues } from '@photo/engine';

export type StepDrag =
  /** A tool, or a layer to add by hand with some settings made. */
  | { kind: 'tool'; toolId: string; values?: FormValues }
  | { kind: 'step'; photoId: string; index: number }
  | { kind: 'group'; photoId: string; groupId: string };

let current: StepDrag | null = null;

export function startStepDrag(event: React.DragEvent, payload: StepDrag) {
  current = payload;
  event.dataTransfer.effectAllowed = payload.kind === 'tool' ? 'copy' : 'move';
  event.dataTransfer.setData('text/plain', payload.kind);
}

export const currentStepDrag = (): StepDrag | null => current;

export function endStepDrag() {
  current = null;
}
