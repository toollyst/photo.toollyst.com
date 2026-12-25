import type { Rect, Size } from '@photo/engine';
import { areaJob, areaReads } from './area';
import type { PhotoDocument } from './document';
import type { Edit } from './edit';
import { editStepProps, insertStep } from './edits';
import { guarded } from './flow-reads';
import type { Flow, PhotoPorts } from './flows';
import { CROP_TOOL, framesPicture } from './photo-side';
import { isStepOn, zoneSpans } from './read';
import { reframeArea } from './reframe';

/*
 * Photoshop's Image › Crop with a selection: the canvas cut to the box
 * round the selection (all it covers, however softly), the selection kept
 * where it was on the picture. It is a Crop layer: the last canvas step
 * when that is a free crop (the box taken within it), else a new one after
 * the canvas steps. The layers keep their pixels (`settleOn`).
 */

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * The canvas (`frame`, pixels) cut to `rect` (0–1 of it), as Image › Crop:
 * the crop step's id. Null when the rect keeps all of it or nothing.
 */
export function cropToRect(
  photo: PhotoDocument,
  frame: Size,
  rect: Rect,
  others: string[],
): Edit<string> | null {
  const x = Math.max(0, rect.x);
  const y = Math.max(0, rect.y);
  const width = Math.min(1, rect.x + rect.width) - x;
  const height = Math.min(1, rect.y + rect.height) - y;
  if (width * frame.width < 1 || height * frame.height < 1) return null;
  if (x <= 0 && y <= 0 && width >= 1 && height >= 1) return null;
  const [start, end] = zoneSpans(photo).canvas;
  const on = photo.steps
    .slice(start, end)
    .filter((step) => isStepOn(photo, step));
  const last = on.at(-1);
  const within =
    last?.toolId === CROP_TOOL &&
    !last.groupId &&
    String(last.values.aspect ?? 'free') === 'free'
      ? (last.values.area as Rect | undefined)
      : undefined;
  // Taken within the free crop that makes the canvas, or a crop of its own.
  const area = within
    ? {
        x: round(within.x + x * within.width),
        y: round(within.y + y * within.height),
        width: round(width * within.width),
        height: round(height * within.height),
      }
    : { x: round(x), y: round(y), width: round(width), height: round(height) };
  let now = photo;
  let stepId = within ? last?.id : undefined;
  if (!stepId) {
    const added = insertStep(
      { ...photo, selection: { kind: 'output' } },
      { toolId: CROP_TOOL, index: end, others },
    );
    if (!added) return null;
    now = {
      ...photo,
      steps: added.steps,
      groups: added.groups ?? photo.groups,
    };
    stepId = added.result;
  }
  const set = editStepProps(now, stepId, [
    ['layer.area', area],
    ['layer.aspect', 'free'],
  ]);
  if (!set) return null;
  // The selection stays on what it was on.
  const kept = photo.area
    ? reframeArea(photo.area, {
        from: frame,
        to: { width: width * frame.width, height: height * frame.height },
        at: { x: -x * frame.width, y: -y * frame.height },
      })
    : undefined;
  return {
    label: 'Crop',
    steps: set.steps,
    ...(now.groups !== photo.groups ? { groups: now.groups } : {}),
    selection: photo.selection,
    ...(kept ? { area: kept } : {}),
    // Of the picture as it is framed: over what frames it.
    ...(on.some(framesPicture) ? { ordered: true as const } : {}),
    result: stepId,
  };
}

/**
 * Image › Crop: the canvas cut to the box round the selection, which the
 * window measures (`areaBounds`). `nothing` without a selection, or when
 * it covers nothing or all of the canvas.
 */
export async function cropToSelectionFlow(
  photo: PhotoDocument,
  ports: Pick<PhotoPorts, 'frame' | 'areaBounds'>,
): Promise<Flow<string>> {
  const job = areaJob(photo);
  if (!job) return { problem: 'nothing' };
  const bounds = await ports.areaBounds(job);
  if (!bounds) return { problem: 'nothing' };
  const { frame } = ports;
  if (!cropToRect(photo, frame, bounds, [])) return { problem: 'nothing' };
  // The box measured is of the selection as it was.
  return guarded(photo, { also: (now) => areaReads(now) }, (now, others) =>
    cropToRect(now, frame, bounds, others),
  );
}
