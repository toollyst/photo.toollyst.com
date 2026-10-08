'use client';

import {
  BOARD_TOOL,
  boardOf,
  continuePath,
  DownloadButton,
  downloadOutputTiles,
  downloadSvg,
  drawPath,
  drawShape,
  drawsVectors,
  formatBytes,
  formatDimensions,
  formatImageType,
  ImageStage,
  isStepOn,
  layerCount,
  msg,
  outputFile,
  type Photo,
  paintStroke,
  placeText,
  StageHandles,
  SUPPORTED_IMAGE_TYPES,
  stageOf,
  stripExtension,
  UndoRedoButtons,
  useAppViewStore,
  useDelayed,
  useLabMode,
  useLayerShortcuts,
  useMaskOverlay,
  useNudgeKeys,
  usePhotoStore,
  useStageEdit,
  useT,
} from '@photo/editor';
import { renderEngine, valuesOf } from '@photo/engine';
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
import { createContext, useContext, useEffect, useState } from 'react';
import {
  DrawOverlay,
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
  const computing = usePhotoStore((s) => s.computing[photo.id] ?? false);
  const status = usePhotoStore((s) => s.status[photo.id]);
  // Quick edits never flash a spinner over the other notes; slow layers say what they do.
  const slow = useDelayed(computing) || (computing && !!status);
  // Pro's keys; Quick (where this canvas is hidden) has its own.
  const pro = useAppViewStore((s) => s.view) === 'pro';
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
  // What is shown and dragged for the selection (the editor's photo stage).
  const edit = useStageEdit(photo, {
    lab,
    comparing,
    preview,
    moving: canvasTool === 'move',
  });
  const {
    results,
    node,
    tool,
    handles,
    mask,
    target,
    setTarget,
    maskMode,
    editing,
    editingMask,
    pathOf,
    editingPoints,
    penEnds,
    tinted,
    overInput,
    shownFrame,
    highlight,
    image,
  } = edit;
  // Arrow keys nudge the selected box, as in Photoshop.
  useNudgeKeys(photo, edit, pro);
  const tiles = results?.tiles ?? [];
  const document = results?.document;
  // Shapes and paths keep their vectors in an SVG file.
  const savesSvg = !document && !tiles.length && drawsVectors(photo);
  const PresetIcon =
    node.kind === 'group'
      ? ((node.group.toolId ? getTool(node.group.toolId)?.icon : undefined) ??
        presets.find((preset) => preset.id === node.group.presetId)?.icon ??
        BookmarkIcon)
      : null;

  // Rulers by default, as in an image editor; a selected box is marked on them.
  const rulers = showRulers && !comparing ? { highlight } : null;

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
                  <StageHandles photo={photo} edit={edit} lab={lab} />
                  {node.kind === 'output' && tiles.length > 1 ? (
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
