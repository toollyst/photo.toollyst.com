'use client';

import { editStepProps, placeLeaningMask, snapSceneOf } from '@photo/doc';
import { fitAspect, type Placement, type Stroke } from '@photo/engine';

import {
  inputAt,
  type Photo,
  stepHandles,
  usePhotoStore,
} from '../../../entities/photo';
import {
  BrushHandles,
  CanvasPicker,
  GroupHandles,
  LineHandles,
  MaskTint,
  maskHandles,
  PathHandles,
  PointHandles,
  RectHandles,
  TransformHandles,
} from '../../../features/canvas-handles';
import { selectOne, usePicked } from '../../../features/edit-steps';
import { msg, useT } from '../../../shared/i18n';

import type { StageEdit } from '../lib/use-stage-edit';
import { ArtboardFrames } from './artboard-frames';
import { GuideLines } from './guide-lines';

type StageHandlesProps = {
  photo: Photo;
  edit: StageEdit;
  /** Lab mode: every layer's handles, raw. */
  lab: boolean;
  /**
   * A press on the picture off every item. Left out, it lets go of what is
   * picked and, over the whole picture, of the selected layer.
   */
  onEmpty?: () => void;
};

/** Moves a step's box, text in a fixed spot placed by hand once it moves. */
function placeStep(
  photoId: string,
  stepId: string,
  lab: boolean,
  box: Placement,
) {
  const store = usePhotoStore.getState();
  const now = store.photos[photoId];
  const index = now?.steps.findIndex((s) => s.id === stepId) ?? -1;
  const step = now?.steps[index];
  if (!now || !step) return;
  const moved = stepHandles(
    step,
    lab,
    inputAt(now, store.results[photoId], index + 1),
  );
  if (moved?.type !== 'transform') return;
  if (moved.anchored) {
    store.editStepProps(photoId, stepId, [
      [moved.anchored.path, moved.anchored.free],
      [moved.path, box],
    ]);
  } else {
    store.editStepProp(photoId, stepId, moved.path, box);
  }
}

/** Moves a place a step holds. */
function movePoint(
  photoId: string,
  stepId: string,
  paths: [x: string, y: string],
  to: { x: number; y: number },
) {
  // To a hundredth of a percent: under a pixel of a 24 MP photo zoomed in.
  const percent = (share: number) => Math.round(share * 10_000) / 100;
  usePhotoStore.getState().edit(photoId, (photo) =>
    editStepProps(photo, stepId, [
      [paths[0], percent(to.x)],
      [paths[1], percent(to.y)],
    ]),
  );
}

/**
 * What is dragged on the photo for the selection, over the picture in its
 * stage: items picked by clicking (and moved by dragging), several moving as
 * one box, the selected step's box, frame, mask or path points.
 */
export function StageHandles({ photo, edit, lab, onEmpty }: StageHandlesProps) {
  const t = useT();
  const {
    node,
    tool,
    picked,
    handles,
    points,
    mask,
    editingBox,
    editingMask,
    editingPoints,
    pathOf,
    editing,
    tinted,
    shapeAspect,
    composite,
    shownFrame,
    pickable,
    artboards,
    group,
    moveTogether,
    startTogether,
  } = edit;
  const name = t(tool?.name ?? msg('Layer'));
  const step = node.kind === 'step' ? node.step : null;
  const editProp = (path: string, value: unknown, separate = false) => {
    if (!step) return;
    usePhotoStore.getState().editStepProp(photo.id, step.id, path, value, {
      separate,
      frame: shownFrame,
    });
  };
  /** Adds a stroke to the mask's as they are now: an agent may have added some. */
  const addStroke = (path: string, stroke: Stroke) => {
    const now = usePhotoStore
      .getState()
      .photos[photo.id]?.steps.find((each) => each.id === step?.id);
    const strokes = now ? maskHandles(now, shownFrame) : null;
    if (strokes?.kind !== 'brush') return;
    editProp(path, [...strokes.value, stroke], true);
  };

  return (
    <>
      {artboards.length ? (
        <ArtboardFrames boards={artboards} frame={shownFrame} />
      ) : null}
      <GuideLines layout={photo.layout} frame={shownFrame} />
      {pickable.length ? (
        <CanvasPicker
          items={pickable}
          picked={picked}
          image={shownFrame}
          selectedId={editing && step ? step.id : undefined}
          together={group?.ids}
          onDragTogether={(offset, first) =>
            moveTogether(
              {
                from: { x: 0, y: 0, width: 1, height: 1 },
                to: { ...offset, width: 1, height: 1 },
              },
              first,
            )
          }
          onMarquee={(ids, adding) => {
            const { selection } = photo;
            const current =
              picked.length > 1
                ? picked
                : selection.kind === 'step'
                  ? [selection.stepId]
                  : [];
            const all = adding ? [...current, ...ids] : ids;
            if (all.length === 1 && !adding) {
              usePicked.getState().clear();
              usePhotoStore
                .getState()
                .select(photo.id, { kind: 'step', stepId: all[0] });
              return;
            }
            usePicked.getState().pick(photo.id, all);
          }}
          onPick={(stepId, adding) => {
            if (adding) {
              // ⇧-click picks several, as in the layer stack.
              const { selection } = photo;
              usePicked
                .getState()
                .toggle(
                  photo.id,
                  stepId,
                  selection.kind === 'step' ? selection.stepId : undefined,
                );
              return;
            }
            selectOne(photo.id, { kind: 'step', stepId });
          }}
          onDrag={(stepId, placement) =>
            placeStep(photo.id, stepId, lab, placement)
          }
          snapFor={(stepId) => snapSceneOf(photo, shownFrame, [stepId])}
          // Off a selected text, shape or image (or several): let go of it.
          onEmpty={
            onEmpty ??
            (() => {
              usePicked.getState().clear();
              if (composite) {
                usePhotoStore.getState().select(photo.id, { kind: 'output' });
              }
            })
          }
        />
      ) : null}
      {group ? (
        <GroupHandles
          items={group.items.map((item) => item.placement)}
          ids={group.ids}
          image={shownFrame}
          onStart={startTogether}
          onChange={(change) => moveTogether(change, false)}
        />
      ) : null}
      {editingMask &&
      tinted &&
      mask &&
      node.kind === 'step' &&
      mask.kind !== 'brush' ? (
        <MaskTint
          mask={mask}
          feather={mask.feather}
          invert={mask.invert}
          image={node.frame}
        />
      ) : null}
      {editingMask && mask && node.kind === 'step' ? (
        mask.kind === 'linear' ? (
          <LineHandles
            line={mask.value}
            image={node.frame}
            label={t('{name} gradient', { name })}
            onChange={(line) => editProp(mask.path, line)}
          />
        ) : mask.kind === 'brush' ? (
          <BrushHandles
            tool="mask"
            strokes={mask.value}
            feather={mask.feather}
            invert={mask.invert}
            tinted={tinted}
            image={node.frame}
            label={t('{name} mask', { name })}
            onStroke={(stroke) => addStroke(mask.path, stroke)}
          />
        ) : mask.kind === 'rect' || mask.kind === 'ellipse' ? (
          <RectHandles
            variant="mask"
            ellipse={mask.kind === 'ellipse'}
            rect={mask.value}
            image={node.frame}
            aspect={0}
            label={t('{name} mask frame', { name })}
            onChange={(rect) => editProp(mask.path, rect)}
          />
        ) : mask.kind === 'leaning' ? (
          <TransformHandles
            placement={mask.value}
            image={node.frame}
            snap={null}
            label={t('{name} mask frame', { name })}
            onChange={(box) => {
              const area = placeLeaningMask(mask.area, box, node.frame);
              if (area) editProp(mask.path, area);
            }}
          />
        ) : null
      ) : editingPoints &&
        pathOf &&
        node.kind === 'step' &&
        handles?.type === 'transform' ? (
        <PathHandles
          path={pathOf.path}
          placement={handles.value as Placement}
          image={node.frame}
          label={t(tool?.name ?? msg('Path'))}
          onChange={(path) => editProp(pathOf.prop, path)}
        />
      ) : editingBox &&
        !group &&
        node.kind === 'step' &&
        handles?.type === 'transform' ? (
        <TransformHandles
          placement={handles.value as Placement}
          aspect={shapeAspect || handles.measured}
          image={node.frame}
          bends={handles.bends}
          snap={snapSceneOf(photo, node.frame, [node.step.id])}
          label={t('{name} box', { name: t(tool?.name ?? msg('Overlay')) })}
          onChange={(placement) => {
            const store = usePhotoStore.getState();
            // Text in a fixed spot is placed by hand once it moves.
            if (handles.anchored) {
              store.editStepProps(photo.id, node.step.id, [
                [handles.anchored.path, handles.anchored.free],
                [handles.path, placement],
              ]);
            } else {
              editProp(handles.path, placement);
            }
          }}
        />
      ) : editingBox &&
        handles?.type === 'rect' &&
        node.kind === 'step' &&
        node.input ? (
        <RectHandles
          rect={fitAspect(handles.rect, handles.aspect, node.input)}
          image={node.input}
          aspect={handles.aspect}
          label={
            tool ? t('{name} frame', { name: t(tool.name) }) : handles.label
          }
          onChange={(rect) => editProp(handles.path, rect)}
        />
      ) : null}
      {/* Over a mask's handles where they meet: both can be dragged. */}
      {points.length && !group && step ? (
        <PointHandles
          points={points.map((point) => ({
            ...point,
            id: point.paths.join(),
            label: t(point.label),
          }))}
          image={shownFrame}
          onMove={(id, to) => {
            const point = points.find(({ paths }) => paths.join() === id);
            if (point) movePoint(photo.id, step.id, point.paths, to);
          }}
        />
      ) : null}
    </>
  );
}
