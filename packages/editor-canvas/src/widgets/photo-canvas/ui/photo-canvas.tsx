'use client';

import {
  BOARD_TOOL,
  BrushHandles,
  boardOf,
  boundsOf,
  CanvasPicker,
  continuePath,
  DownloadButton,
  downloadOutputTiles,
  downloadSvg,
  drawnPlacement,
  drawPath,
  drawShape,
  drawsVectors,
  formatBytes,
  formatDimensions,
  formatImageType,
  GroupHandles,
  ImageStage,
  inputAt,
  isModKey,
  isStepLocked,
  isStepOn,
  isTypingTarget,
  LineHandles,
  lastInFrame,
  layerCount,
  MaskTint,
  maskHandles,
  maskOverlayShown,
  msg,
  nodeOf,
  outputFile,
  outputOf,
  PathHandles,
  type Photo,
  paintStroke,
  placedItems,
  placeText,
  RectHandles,
  type StageImage,
  SUPPORTED_IMAGE_TYPES,
  stageOf,
  stepHandles,
  stripExtension,
  TransformHandles,
  UndoRedoButtons,
  useAppViewStore,
  useDelayed,
  useLabMode,
  useLayerShortcuts,
  useMaskOverlay,
  usePhotoStore,
  usePicked,
  useT,
  zoneSpans,
} from '@photo/editor';
import {
  type Artboard,
  boxToImage,
  fitAspect,
  layerKindOf,
  openEnds,
  type PathData,
  type PathXY,
  type Placement,
  renderEngine,
  type Size,
  valuesOf,
} from '@photo/engine';
import {
  artboardsOf,
  type GroupTransform,
  inGroup,
  type PhotoDocument,
  placedBox,
  transformSteps,
} from '@photo/engine-director';
import { getTool, presets } from '@photo/engine-tools';
import { ButtonGroup } from '@photo/ui/components/button-group';
import { toast } from '@photo/ui/components/toast';
import { cn } from '@photo/ui/lib/utils';
import { IconButton } from '@photo/ui-fields';
import {
  BookmarkIcon,
  DiamondIcon,
  EyeIcon,
  EyeOffIcon,
  FileCodeIcon,
  FileTextIcon,
  FolderArchiveIcon,
  GridIcon,
  ImageIcon,
  InfoIcon,
  LoaderCircleIcon,
  PenLineIcon,
  RulerIcon,
  ScanIcon,
  SplitSquareHorizontalIcon,
  SquareDashedIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  DrawOverlay,
  type PenEnd,
  ToolOptions,
  ToolStrip,
  useCanvasTools,
  useCanvasView,
  useToolShortcuts,
  useZoomShortcuts,
} from '../../../features/canvas-tools';
import { AlignMenu } from './align-menu';
import { ShapeMenu } from './shape-menu';

/** Set while the stage shows rulers, so status chips sit below the top one. */
const RulersShown = createContext(false);

function Chip({
  tone,
  children,
}: {
  tone: 'busy' | 'warn' | 'error' | 'info';
  children: React.ReactNode;
}) {
  const lowered = useContext(RulersShown);
  return (
    <span
      className={cn(
        'absolute right-3 z-20 inline-flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-2xl border bg-background px-3 py-1 text-xs font-medium shadow-sm [&_svg]:size-3.5 [&_svg]:shrink-0',
        // Below the top ruler when it shows.
        lowered ? 'top-8' : 'top-3',
        tone === 'busy' && 'text-brand',
        tone === 'warn' && 'text-warning',
        tone === 'error' && 'text-destructive',
        tone === 'info' && 'text-muted-foreground',
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
        {children}
      </span>
    </span>
  );
}

/** Where a split output is cut, with each file's number. */
function SplitLines({ columns, count }: { columns: number; count: number }) {
  const rows = Math.max(1, Math.ceil(count / columns));
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {Array.from({ length: count }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: cells are positions
          key={i}
          className="absolute border border-dashed border-white/80 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.25)]"
          style={{
            left: `${((i % columns) * 100) / columns}%`,
            top: `${(Math.floor(i / columns) * 100) / rows}%`,
            width: `${100 / columns}%`,
            height: `${100 / rows}%`,
          }}
        >
          <span className="absolute top-1.5 left-1.5 rounded-md bg-black/60 px-1.5 font-mono text-[11px] text-white">
            {i + 1}
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * The design's pages over the picture, each with its name, as Illustrator
 * draws its artboards. `frame` is the picture in pixels, as the pages are.
 */
function ArtboardFrames({
  boards,
  frame,
}: {
  boards: readonly Artboard[];
  frame: Size;
}) {
  const share = (value: number, of: number) => `${(value / of) * 100}%`;
  return (
    <div
      aria-hidden="true"
      data-artboards={boards.length}
      className="pointer-events-none absolute inset-0"
    >
      {boards.map((board, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: pages are kept in order
          key={i}
          className="absolute border border-dashed border-white/80 shadow-[inset_0_0_0_1px_rgb(0_0_0/0.25)]"
          style={{
            left: share(board.x, frame.width),
            top: share(board.y, frame.height),
            width: share(board.width, frame.width),
            height: share(board.height, frame.height),
          }}
        >
          <span className="absolute top-1.5 left-1.5 max-w-[calc(100%-0.75rem)] rounded-md bg-black/60 px-1.5 font-mono text-[11px] text-white [overflow-wrap:anywhere]">
            {board.name}
          </span>
        </span>
      ))}
    </div>
  );
}

const NO_IDS: string[] = [];

/** Puts the caret in a Settings field once it is there, e.g. new text's box. */
function focusField(id: string) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const field = document.getElementById(id);
      if (
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement
      ) {
        field.focus();
        field.select();
      }
    }),
  );
}

function CanvasView({ photo }: { photo: Photo }) {
  const t = useT();
  const results = usePhotoStore((s) => s.results[photo.id]);
  const tiles = results?.tiles ?? [];
  // Files cut in a grid; an artboard's file is named.
  const split = tiles.length > 0 && tiles[0].name === undefined;
  const document = results?.document;
  // Shapes and paths keep their vectors in an SVG file (one per artboard).
  const savesSvg = !document && !split && drawsVectors(photo);
  const computing = usePhotoStore((s) => s.computing[photo.id] ?? false);
  const status = usePhotoStore((s) => s.status[photo.id]);
  // Quick edits never flash a spinner over the other notes; slow layers say what they do.
  const slow = useDelayed(computing) || (computing && !!status);
  // Pro's keys; Quick (where this canvas is hidden) has its own.
  const pro = useAppViewStore((s) => s.view) === 'pro';
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : NO_IDS));
  useToolShortcuts(pro);
  useLayerShortcuts(photo.id, pro);
  useZoomShortcuts(photo.id, pro);
  // Space held: the hand drags the picture.
  const canvasTool = useCanvasTools((s) => s.tool);
  const hand = useCanvasTools((s) => s.spaceHand) ? 'pan' : null;
  const showRulers = useCanvasView((s) => s.rulers);
  const toggleRulers = useCanvasView((s) => s.toggleRulers);
  useEffect(() => useCanvasView.getState().load(), []);
  const lab = useLabMode();
  const [comparing, setComparing] = useState(false);
  const [preview, setPreview] = useState(false);
  // Comparing and the preview toggle are for what is selected: another
  // selection starts without them. The view itself stays, so nothing blinks.
  const selected = `${photo.id}:${
    photo.selection.kind === 'step'
      ? photo.selection.stepId
      : photo.selection.kind === 'group'
        ? photo.selection.groupId
        : photo.selection.kind
  }`;
  const [shownFor, setShownFor] = useState(selected);
  if (shownFor !== selected) {
    setShownFor(selected);
    setComparing(false);
    setPreview(false);
  }
  const node = nodeOf(photo, results);

  const tool = node.kind === 'step' ? getTool(node.step.toolId) : undefined;
  // A locked one keeps its place: no handles, no nudging, no picking.
  const handles =
    node.kind === 'step' &&
    isStepOn(photo, node.step) &&
    !isStepLocked(photo, node.step)
      ? stepHandles(node.step, lab, node.frame)
      : null;
  const PresetIcon =
    node.kind === 'group'
      ? ((node.group.toolId ? getTool(node.group.toolId)?.icon : undefined) ??
        presets.find((preset) => preset.id === node.group.presetId)?.icon ??
        BookmarkIcon)
      : null;
  // A layer's mask is shaped on the canvas too: its frame or gradient points.
  const mask =
    node.kind === 'step' &&
    isStepOn(photo, node.step) &&
    !isStepLocked(photo, node.step)
      ? maskHandles(node.step)
      : null;
  const stepId = node.kind === 'step' ? node.step.id : null;
  const [target, setTarget] = useState({
    stepId,
    kind: mask?.kind ?? null,
    mask: false,
    points: false,
  });
  if (target.stepId !== stepId || target.kind !== (mask?.kind ?? null)) {
    // A mask just chosen for this step is what you want to shape next.
    setTarget({
      stepId,
      kind: mask?.kind ?? null,
      mask: target.stepId === stepId && !!mask,
      points: false,
    });
  }
  // With both a box and a mask, a toolbar button picks which one you drag.
  const maskMode = !!mask && (!handles || target.mask);
  const editing = (!!handles || !!mask) && !preview;
  const editingBox = !!handles && !preview && !maskMode;
  const editingMask = !!mask && !preview && maskMode;
  // A path's points, edited in place of its box when asked.
  const pathOf =
    node.kind === 'step' &&
    node.step.toolId === 'layer:path' &&
    handles?.type === 'transform'
      ? (() => {
          const pathTool = getTool(node.step.toolId);
          return pathTool
            ? {
                path: valuesOf(pathTool, node.step).path as PathData,
                prop: handles.path.replace(/placement$/, 'path'),
              }
            : null;
        })()
      : null;
  const editingPoints = editingBox && !!pathOf && target.points;
  // The selected path's open ends, in 0–1 units of the picture: the pen
  // started on one carries the path on, the other end closes it.
  const penEnds: PenEnd[] =
    pathOf && handles?.type === 'transform' && node.kind === 'step'
      ? openEnds(pathOf.path).map(({ subpath, end, point }) => {
          const placement = handles.value as Placement;
          const toImage = (p: PathXY) => boxToImage(p, placement, node.frame);
          const points = pathOf.path[subpath].points;
          // Facing out: the start's handles swap, as if it were an end.
          const out = end === 'end' ? point.out : point.in;
          const into = end === 'end' ? point.in : point.out;
          const other = end === 'end' ? points[0] : points[points.length - 1];
          return {
            subpath,
            end,
            point: {
              ...toImage(point),
              ...(into ? { in: toImage(into) } : {}),
              ...(out ? { out: toImage(out) } : {}),
            },
            other: points.length > 1 ? toImage(other) : null,
          };
        })
      : [];
  const overlayChoice = useMaskOverlay((s) => s.shown);
  const tinted = !!mask && maskOverlayShown(overlayChoice, mask.kind);
  // Width / height of the picture an overlay's box follows, e.g. a logo.
  const shapeAspect = usePhotoStore((s) => {
    const id = handles?.shapeOf;
    const other = id ? s.photos[id] : undefined;
    if (!id || !other) return 0;
    const size = outputOf(other, s.results[id]);
    return size.height ? size.width / size.height : 0;
  });
  // A frame (crop, blur area) is drawn over the step's input; an overlay's
  // box sits over the result, so you see it as you move it.
  const overInput = editingBox && handles?.type === 'rect';
  const pictureAspect = (photoId: string) => {
    const { photos, results: all } = usePhotoStore.getState();
    const other = photos[photoId];
    if (!other) return 0;
    const size = outputOf(other, all[photoId]);
    return size.height ? size.width / size.height : 0;
  };
  // A layer added by hand is edited over the whole picture, as in an image
  // editor: the layers above it stay in view. A tool shows its own result.
  const composite =
    node.kind === 'step' &&
    !!layerKindOf(node.step.toolId) &&
    isStepOn(photo, node.step) &&
    !comparing &&
    !overInput;
  // The frame shown, when it is a step's result: texts, images and shapes in
  // it can be picked by clicking them.
  const shownIndex =
    node.kind === 'step'
      ? composite
        ? lastInFrame(photo, node.index)
        : node.index
      : node.kind === 'group'
        ? node.end
        : node.kind === 'output'
          ? photo.steps.length - 1
          : -1;
  const shownFrame = inputAt(photo, results, shownIndex + 1);
  // The design's pages, over any picture of the finished canvas: after its
  // canvas steps, and not while a frame is dragged over a step's input.
  const boards =
    !overInput && shownIndex >= zoneSpans(photo).canvas[1] - 1
      ? (artboardsOf(photo)?.boards ?? [])
      : [];
  const pickable =
    !overInput && !editingMask && !comparing && !split && shownIndex >= 0
      ? placedItems(photo, shownIndex, shownFrame, pictureAspect).filter(
          (item) =>
            !isStepLocked(
              photo,
              photo.steps.find((step) => step.id === item.stepId),
            ),
        )
      : [];
  // Several picked (⇧-click, a box dragged), or a layer selected: their
  // boxes move, scale and turn as one, in one box.
  const named =
    picked.length > 1
      ? picked
      : node.kind === 'step' &&
          node.step.toolId === BOARD_TOOL &&
          node.step.groupId
        ? [node.step.groupId]
        : node.kind === 'group' && node.group.board
          ? [node.group.id]
          : [];
  const togetherItems =
    named.length && canvasTool === 'move'
      ? pickable.filter((item) => {
          const step = photo.steps.find((each) => each.id === item.stepId);
          return (
            !!step &&
            !!placedBox(step) &&
            named.some((id) => {
              // A layer's own step stands for the layer.
              const board = photo.steps.find(
                (each) => each.id === id && each.toolId === BOARD_TOOL,
              )?.groupId;
              const groupId = board ?? (photo.groups[id] ? id : undefined);
              return groupId
                ? inGroup(photo.groups, step, groupId)
                : id === step.id;
            })
          );
        })
      : [];
  const group =
    togetherItems.length > 1 || (named.length === 1 && togetherItems.length)
      ? { ids: togetherItems.map((item) => item.stepId), items: togetherItems }
      : null;
  // What a drag measures from: the photo as it was when the drag began.
  const dragStart = useRef<PhotoDocument | null>(null);
  const moveTogether = (how: GroupTransform, first: boolean) => {
    const store = usePhotoStore.getState();
    const now = store.photos[photo.id];
    if (!group || !now) return;
    if (first || !dragStart.current) {
      dragStart.current = {
        steps: now.steps,
        groups: now.groups,
        selection: now.selection,
      };
    }
    const start = dragStart.current;
    store.edit(photo.id, () =>
      transformSteps(start, group.ids, { ...how, size: shownFrame }),
    );
  };

  // Arrow keys nudge the selected box a pixel, Shift ten, as in Photoshop.
  const nudgeStep = node.kind === 'step' ? node.step.id : null;
  const nudgeFrame = node.kind === 'step' ? node.frame : null;
  useEffect(() => {
    if (!pro) return;
    // Several together: all of them move.
    const single =
      !group && nudgeStep && handles?.type === 'transform' ? handles : null;
    if (!group && !single) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const move = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[event.key];
      if (
        !move ||
        event.defaultPrevented ||
        event.altKey ||
        isModKey(event) ||
        isTypingTarget(event.target) ||
        (event.target instanceof Element &&
          event.target.closest(
            '[aria-roledescription], [role="slider"], [role="tablist"], [role="radiogroup"], [role="toolbar"], [role="menu"]',
          ))
      ) {
        return;
      }
      event.preventDefault();
      const step = event.shiftKey ? 10 : 1;
      if (group) {
        const { width, height } = shownFrame;
        if (!width || !height) return;
        const unit = { x: 0, y: 0, width: 1, height: 1 };
        usePhotoStore.getState().edit(photo.id, (now) =>
          transformSteps(now, group.ids, {
            from: unit,
            to: {
              ...unit,
              x: (move[0] * step) / width,
              y: (move[1] * step) / height,
            },
          }),
        );
        return;
      }
      const size = nudgeFrame;
      if (!single || !nudgeStep || !size?.width || !size.height) return;
      const placement = single.value as Placement;
      const next = {
        ...placement,
        x: placement.x + (move[0] * step) / size.width,
        y: placement.y + (move[1] * step) / size.height,
      };
      const store = usePhotoStore.getState();
      if (single.anchored) {
        store.editStepProps(photo.id, nudgeStep, [
          [single.anchored.path, single.anchored.free],
          [single.path, next],
        ]);
      } else {
        store.editStepProp(photo.id, nudgeStep, single.path, next);
      }
    };
    // `document` here is the photo's PDF output.
    window.document.addEventListener('keydown', onKeyDown);
    return () => window.document.removeEventListener('keydown', onKeyDown);
  });

  // A layer added by hand gets an image editor's rulers, marking its box.
  const drawn =
    node.kind === 'step' && handles?.type === 'transform'
      ? drawnPlacement(node.step, node.frame, pictureAspect)
      : null;
  // Rulers by default, as in an image editor; a selected box is marked on them.
  const rulers =
    showRulers && !comparing
      ? {
          highlight:
            node.kind !== 'step'
              ? null
              : editingMask && (mask.kind === 'rect' || mask.kind === 'ellipse')
                ? mask.value
                : drawn
                  ? boundsOf(drawn, node.frame)
                  : overInput && handles && node.input
                    ? fitAspect(handles.rect, handles.aspect, node.input)
                    : null,
        }
      : null;

  const title =
    node.kind === 'source'
      ? t('Background')
      : node.kind === 'output'
        ? t('Output')
        : node.kind === 'group'
          ? t(node.group.name)
          : node.step.toolId === BOARD_TOOL
            ? t(boardOf(photo, node.step)?.name ?? msg('Layer'))
            : t(tool?.name ?? msg('Unavailable tool'));
  const Icon =
    node.kind === 'source'
      ? ImageIcon
      : node.kind === 'output'
        ? DiamondIcon
        : (PresetIcon ?? tool?.icon ?? ImageIcon);
  // Steps are named by their tool: the Steps list has no numbers to match.
  const first =
    node.kind === 'step' ? node.index : node.kind === 'group' ? node.start : 0;
  const previous =
    first > 0 ? getTool(photo.steps[first - 1].toolId) : undefined;
  const before = t(previous?.name ?? msg('Background'));
  const baseName = stripExtension(photo.name);
  const part =
    node.kind === 'step'
      ? (tool?.slug ?? 'step')
      : node.kind === 'group'
        ? 'recipe'
        : node.kind;

  const image: StageImage =
    node.kind === 'output'
      ? {
          width: node.asset.width,
          height: node.asset.height,
          url: node.asset.url,
          thumbUrl: node.asset.thumbUrl,
        }
      : stageOf(
          photo.id,
          overInput && node.input
            ? node.input
            : composite
              ? shownFrame
              : node.frame,
        );
  const compareWith =
    node.input && !editing ? stageOf(photo.id, node.input) : null;

  const size =
    node.kind === 'output'
      ? node.asset
      : overInput && node.input
        ? node.input
        : node.frame;
  const detail =
    node.kind === 'group'
      ? node.group.enabled
        ? node.group.toolId
          ? t('Tool · {count} layers', { count: node.end - node.start + 1 })
          : t('Recipe · {count} layers', { count: node.end - node.start + 1 })
        : t('hidden · shows what is under it')
      : node.kind === 'step'
        ? isStepOn(photo, node.step)
          ? tool
            ? tool.summarize(valuesOf(tool, node.step), t)
            : ''
          : t('hidden · shows what is under it')
        : node.kind === 'output'
          ? t('{shown} of {all} layers shown', layerCount(photo))
          : photo.name;

  const stepFile = (key: string) => () => {
    const type = (SUPPORTED_IMAGE_TYPES as readonly string[]).includes(
      photo.source.type,
    )
      ? photo.source.type
      : 'image/png';
    return renderEngine.export(photo.id, key, type);
  };

  return (
    <>
      <div className="flex min-h-11 shrink-0 items-center gap-3 border-b px-3 py-1.5">
        <UndoRedoButtons photoId={photo.id} />
        <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 shrink-0 text-brand" />
          <span className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
        </h2>
        <ButtonGroup>
          <IconButton
            variant="outline"
            className={cn(
              'bg-background',
              showRulers && 'bg-brand/10 text-brand',
            )}
            label={showRulers ? t('Hide rulers') : t('Show rulers')}
            shortcut="⌘R"
            aria-pressed={showRulers}
            icon={<RulerIcon />}
            onClick={toggleRulers}
          />
          {mask ? (
            <IconButton
              variant="outline"
              className={cn(
                'bg-background',
                editingMask && tinted && 'bg-brand/10 text-brand',
              )}
              label={t('Show the mask')}
              aria-pressed={editingMask && tinted}
              icon={<EyeIcon />}
              onClick={() => {
                const { setShown } = useMaskOverlay.getState();
                if (editingMask) setShown(!tinted);
                else {
                  setPreview(false);
                  setTarget({ ...target, mask: true });
                  setShown(true);
                }
              }}
            />
          ) : null}
          {mask && handles ? (
            <IconButton
              variant="outline"
              className={cn(
                'bg-background',
                editingMask && 'bg-brand/10 text-brand',
              )}
              label={t('Edit the mask')}
              aria-pressed={editingMask}
              icon={<SquareDashedIcon />}
              onClick={() => {
                setPreview(false);
                setTarget({ ...target, mask: !editingMask });
              }}
            />
          ) : null}
          <AlignMenu photo={photo} />
          <ShapeMenu photo={photo} />
          {pathOf && handles ? (
            <IconButton
              variant="outline"
              className={cn(
                'bg-background',
                editingPoints && 'bg-brand/10 text-brand',
              )}
              label={editingPoints ? t('Edit the box') : t('Edit points')}
              aria-pressed={editingPoints}
              icon={<PenLineIcon />}
              onClick={() => {
                setPreview(false);
                setTarget({ ...target, points: !target.points });
              }}
            />
          ) : null}
          {handles || mask ? (
            <IconButton
              variant="outline"
              className={cn(
                'bg-background',
                editing && 'bg-brand/10 text-brand',
              )}
              label={
                maskMode
                  ? editing
                    ? t('Show the result')
                    : t('Edit the mask')
                  : handles?.type === 'transform'
                    ? editing
                      ? t('Hide the box')
                      : t('Show the box')
                    : editing
                      ? t('Show the result')
                      : t('Edit the frame')
              }
              aria-pressed={editing}
              icon={<ScanIcon />}
              onClick={() => setPreview((value) => !value)}
            />
          ) : null}
          <IconButton
            variant="outline"
            className={cn(
              'bg-background',
              comparing && compareWith && 'bg-brand/10 text-brand',
            )}
            label={
              !compareWith
                ? editing
                  ? t('Compare is off while editing the frame')
                  : t('Nothing comes before the source')
                : comparing
                  ? t('Stop comparing')
                  : t('Compare with {name}', { name: before })
            }
            aria-pressed={comparing && !!compareWith}
            disabled={!compareWith}
            icon={<SplitSquareHorizontalIcon />}
            onClick={() => setComparing((value) => !value)}
          />
          {node.kind === 'output' && document ? (
            <DownloadButton
              className="bg-background"
              getFile={() => outputFile(photo.id)}
              fileName={baseName}
              label={
                document.pages === 1
                  ? t('Download PDF (1 page)')
                  : t('Download PDF ({count} pages)', {
                      count: document.pages,
                    })
              }
            />
          ) : node.kind === 'step' || node.kind === 'group' ? (
            <DownloadButton
              className="bg-background"
              getFile={stepFile(node.frame.key)}
              fileName={`${baseName}-${part}`}
              label={t('Download {name}', { name: title })}
            />
          ) : node.kind === 'output' && tiles.length ? (
            <IconButton
              variant="outline"
              className="bg-background"
              label={t('Download {count} images (ZIP)', {
                count: tiles.length,
              })}
              icon={<FolderArchiveIcon />}
              onClick={() => void downloadOutputTiles(photo.id, baseName)}
            />
          ) : (
            <DownloadButton
              className="bg-background"
              asset={node.kind === 'source' ? photo.source : undefined}
              getFile={() => outputFile(photo.id)}
              fileName={`${baseName}-${part}`}
              label={
                node.kind === 'source'
                  ? t('Download source')
                  : t('Download output')
              }
            />
          )}
          {node.kind === 'output' && savesSvg ? (
            <IconButton
              variant="outline"
              className="bg-background"
              label={t('Download as SVG')}
              icon={<FileCodeIcon />}
              onClick={() =>
                void downloadSvg(photo.id).catch(() =>
                  toast.add({
                    type: 'error',
                    title: t('Couldn’t download'),
                  }),
                )
              }
            />
          ) : null}
        </ButtonGroup>
      </div>

      <div className="flex min-h-0 flex-1">
        <ToolStrip className="shrink-0 border-r bg-sidebar p-1" />
        <div data-photo-canvas className="flex min-w-0 flex-1 flex-col">
          <RulersShown.Provider value={!!rulers}>
            <ImageStage
              zoom={photo.id}
              hand={hand}
              image={image}
              compareWith={compareWith}
              comparing={comparing}
              labels={{ before, after: title }}
              alt={`${photo.name}, ${title}`}
              rulers={rulers}
              busy={computing}
              overlay={
                <>
                  {boards.length ? (
                    <ArtboardFrames boards={boards} frame={shownFrame} />
                  ) : null}
                  {pickable.length ? (
                    <CanvasPicker
                      items={pickable}
                      picked={picked}
                      image={shownFrame}
                      selectedId={
                        editing && node.kind === 'step'
                          ? node.step.id
                          : undefined
                      }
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
                          // ⇧-click picks several, as in the Layers window.
                          const { selection } = photo;
                          usePicked
                            .getState()
                            .toggle(
                              photo.id,
                              stepId,
                              selection.kind === 'step'
                                ? selection.stepId
                                : undefined,
                            );
                          return;
                        }
                        usePicked.getState().clear();
                        usePhotoStore
                          .getState()
                          .select(photo.id, { kind: 'step', stepId });
                      }}
                      onDrag={(stepId, placement) => {
                        const store = usePhotoStore.getState();
                        const now = store.photos[photo.id];
                        const index =
                          now?.steps.findIndex((s) => s.id === stepId) ?? -1;
                        const step = now?.steps[index];
                        if (!now || !step) return;
                        const moved = stepHandles(
                          step,
                          lab,
                          inputAt(now, store.results[photo.id], index + 1),
                        );
                        if (moved?.type !== 'transform') return;
                        // Text in a fixed spot is placed by hand once it moves.
                        if (moved.anchored) {
                          store.editStepProps(photo.id, stepId, [
                            [moved.anchored.path, moved.anchored.free],
                            [moved.path, placement],
                          ]);
                        } else {
                          store.editStepProp(
                            photo.id,
                            stepId,
                            moved.path,
                            placement,
                          );
                        }
                      }}
                      // Off a selected text, shape or image (or several): let go of it.
                      onEmpty={() => {
                        usePicked.getState().clear();
                        if (composite) {
                          usePhotoStore
                            .getState()
                            .select(photo.id, { kind: 'output' });
                        }
                      }}
                    />
                  ) : null}
                  {group ? (
                    <GroupHandles
                      items={group.items.map((item) => item.placement)}
                      image={shownFrame}
                      onStart={() => {
                        dragStart.current = null;
                      }}
                      onChange={(change) => moveTogether(change, false)}
                    />
                  ) : null}
                  {editingMask &&
                  tinted &&
                  node.kind === 'step' &&
                  mask.kind !== 'brush' ? (
                    <MaskTint
                      mask={mask}
                      feather={mask.feather}
                      invert={mask.invert}
                      image={node.frame}
                    />
                  ) : null}
                  {editingMask && node.kind === 'step' ? (
                    mask.kind === 'linear' ? (
                      <LineHandles
                        line={mask.value}
                        image={node.frame}
                        label={t('{name} gradient', {
                          name: t(tool?.name ?? msg('Layer')),
                        })}
                        onChange={(line) =>
                          usePhotoStore
                            .getState()
                            .editStepProp(
                              photo.id,
                              node.step.id,
                              mask.path,
                              line,
                            )
                        }
                      />
                    ) : mask.kind === 'brush' ? (
                      <BrushHandles
                        strokes={mask.value}
                        feather={mask.feather}
                        invert={mask.invert}
                        tinted={tinted}
                        image={node.frame}
                        label={t('{name} mask', {
                          name: t(tool?.name ?? msg('Layer')),
                        })}
                        onStroke={(strokes) =>
                          usePhotoStore
                            .getState()
                            .editStepProp(
                              photo.id,
                              node.step.id,
                              mask.path,
                              strokes,
                              {
                                separate: true,
                              },
                            )
                        }
                      />
                    ) : mask.kind === 'rect' || mask.kind === 'ellipse' ? (
                      <RectHandles
                        variant="mask"
                        ellipse={mask.kind === 'ellipse'}
                        rect={mask.value}
                        image={node.frame}
                        aspect={0}
                        label={t('{name} mask frame', {
                          name: t(tool?.name ?? msg('Layer')),
                        })}
                        onChange={(rect) =>
                          usePhotoStore
                            .getState()
                            .editStepProp(
                              photo.id,
                              node.step.id,
                              mask.path,
                              rect,
                            )
                        }
                      />
                    ) : null
                  ) : editingPoints &&
                    pathOf &&
                    node.kind === 'step' &&
                    handles.type === 'transform' ? (
                    <PathHandles
                      path={pathOf.path}
                      placement={handles.value as Placement}
                      image={node.frame}
                      label={t(tool?.name ?? msg('Path'))}
                      onChange={(path) =>
                        usePhotoStore
                          .getState()
                          .editStepProp(
                            photo.id,
                            node.step.id,
                            pathOf.prop,
                            path,
                          )
                      }
                    />
                  ) : editingBox &&
                    !group &&
                    node.kind === 'step' &&
                    handles.type === 'transform' ? (
                    <TransformHandles
                      placement={handles.value as Placement}
                      aspect={shapeAspect || handles.measured}
                      image={node.frame}
                      bends={handles.bends}
                      label={t('{name} box', {
                        name: t(tool?.name ?? msg('Overlay')),
                      })}
                      onChange={(placement) => {
                        const store = usePhotoStore.getState();
                        // Text in a fixed spot is placed by hand once it moves.
                        if (handles.anchored) {
                          store.editStepProps(photo.id, node.step.id, [
                            [handles.anchored.path, handles.anchored.free],
                            [handles.path, placement],
                          ]);
                        } else {
                          store.editStepProp(
                            photo.id,
                            node.step.id,
                            handles.path,
                            placement,
                          );
                        }
                      }}
                    />
                  ) : editingBox && node.kind === 'step' && node.input ? (
                    <RectHandles
                      rect={fitAspect(handles.rect, handles.aspect, node.input)}
                      image={node.input}
                      aspect={handles.aspect}
                      label={
                        tool
                          ? t('{name} frame', { name: t(tool.name) })
                          : handles.label
                      }
                      onChange={(rect) =>
                        usePhotoStore
                          .getState()
                          .editStepProp(
                            photo.id,
                            node.step.id,
                            handles.path,
                            rect,
                          )
                      }
                    />
                  ) : node.kind === 'output' && split && tiles.length > 1 ? (
                    <SplitLines
                      columns={Math.max(
                        1,
                        Math.round(node.asset.width / tiles[0].width),
                      )}
                      count={tiles.length}
                    />
                  ) : null}
                  <DrawOverlay
                    image={image}
                    onText={(point) => {
                      const now = usePhotoStore.getState().photos[photo.id];
                      const id = now && placeText(now, point, shownFrame);
                      useCanvasTools.getState().setTool('move');
                      // Ready to type: the new text's box in Settings.
                      if (id) focusField(`${id}-text`);
                    }}
                    onShape={(shape, rect) => {
                      const now = usePhotoStore.getState().photos[photo.id];
                      if (now) {
                        drawShape(
                          now,
                          shape,
                          rect,
                          useCanvasTools.getState().shapeColor,
                        );
                      }
                      useCanvasTools.getState().setTool('move');
                    }}
                    penEnds={penEnds}
                    onPath={(points, closed, from) => {
                      const now = usePhotoStore.getState().photos[photo.id];
                      // Carried on from the selected path's end.
                      if (now && from && node.kind === 'step') {
                        continuePath(
                          now,
                          node.step.id,
                          from,
                          points,
                          closed,
                          node.frame,
                        );
                        return;
                      }
                      // The pen stays: the next click starts another path.
                      if (now) {
                        drawPath(
                          now,
                          points,
                          closed,
                          useCanvasTools.getState().shapeColor,
                        );
                      }
                    }}
                    onStroke={(stroke) => {
                      const now = usePhotoStore.getState().photos[photo.id];
                      if (now && !paintStroke(now, stroke)) {
                        toast.add({
                          type: 'info',
                          title: t('Nothing to erase here'),
                          description: t(
                            'Select a Paint layer first. The eraser takes away its paint.',
                          ),
                        });
                      }
                    }}
                  />
                </>
              }
            >
              <ToolOptions
                className={cn(
                  'absolute z-20',
                  rulers ? 'top-8 left-8' : 'top-3 left-3',
                )}
              />
              {slow ? (
                <Chip tone="busy">
                  <LoaderCircleIcon className="animate-spin" />
                  <span>{status ? t(status) : t('Recalculating')}</span>
                </Chip>
              ) : node.kind === 'step' && node.result?.error ? (
                <Chip tone="error">
                  <TriangleAlertIcon />
                  <span>{t(node.result.error)}</span>
                </Chip>
              ) : (node.kind === 'step' && !isStepOn(photo, node.step)) ||
                (node.kind === 'group' && !node.group.enabled) ? (
                <Chip tone="warn">
                  <EyeOffIcon />
                  <span>{t('Hidden · showing what is under it')}</span>
                </Chip>
              ) : overInput ? (
                <Chip tone="info">
                  <EyeIcon />
                  <span>{t('Showing the input · drag the frame')}</span>
                </Chip>
              ) : node.kind === 'output' && results?.note ? (
                <Chip tone="warn">
                  <InfoIcon />
                  <span>{t(results.note)}</span>
                </Chip>
              ) : node.kind === 'output' && document ? (
                <Chip tone="info">
                  <FileTextIcon />
                  <span>
                    {document.pages === 1
                      ? t('Saves as a PDF · 1 page')
                      : t('Saves as a PDF · {count} pages', {
                          count: document.pages,
                        })}
                  </span>
                </Chip>
              ) : node.kind === 'output' && tiles.length ? (
                <Chip tone="info">
                  <GridIcon />
                  <span>
                    {t('Saves as {count} images', { count: tiles.length })}
                  </span>
                </Chip>
              ) : null}
            </ImageStage>
          </RulersShown.Provider>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 border-t bg-sidebar px-3 py-2 font-mono text-[11.5px] text-muted-foreground">
        <span className="font-medium text-foreground">{title}</span>
        {detail ? (
          <span className="min-w-0 [overflow-wrap:anywhere]">{detail}</span>
        ) : null}
        <span>{formatDimensions(size.width, size.height)}</span>
        {node.kind === 'output' ? (
          <>
            <span>{formatImageType(node.asset.type)}</span>
            <span>{formatBytes(node.asset.size)}</span>
          </>
        ) : node.kind === 'source' ? (
          <>
            <span>{formatImageType(photo.source.type)}</span>
            <span>{formatBytes(photo.source.size)}</span>
          </>
        ) : (
          <span>{t('Lossless preview')}</span>
        )}
      </div>
    </>
  );
}

/** The editor for the active photo: toolbar, canvas and details. */
export function PhotoCanvas({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!photo) return null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CanvasView photo={photo} />
    </div>
  );
}
