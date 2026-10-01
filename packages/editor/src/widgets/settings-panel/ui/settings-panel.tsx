'use client';

import { layerKindOf } from '@photo/engine';
import { getTool, presets } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@photo/ui/components/empty';
import { Input } from '@photo/ui/components/input';
import {
  BookmarkIcon,
  ChevronLeftIcon,
  ClipboardCopyIcon,
  DiamondIcon,
  ImageIcon,
  MapPinIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  UngroupIcon,
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import {
  BOARD_TOOL,
  boardOf,
  type Frame,
  inputAt,
  insertionIndex,
  layerCount,
  nodeOf,
  outputOf,
  type Photo,
  sourceFrame,
  stepZone,
  usePhotoStore,
} from '../../../entities/photo';
import { freeWhereItWas } from '../../../features/canvas-handles';
import { TileDownloads } from '../../../features/download-image';
import { Histogram } from '../../../features/histogram';
import {
  CurveBackdrop,
  copyToolSnippet,
  LayerInspector,
  ToolForm,
} from '../../../features/step-form';
import { type PhotoMetadata, readMetadata } from '../../../shared/lib/exif';
import {
  formatBytes,
  formatDimensions,
  formatImageType,
  percentChange,
  stripExtension,
} from '../../../shared/lib/format';
import { useLabMode } from '../../../shared/lib/lab';
import { cn } from '../../../shared/lib/utils';
import { HelpTip } from '../../../shared/ui/help-tip';
import { IconButton } from '../../../shared/ui/icon-button';
import { scrollAreaClass } from '../../../shared/ui/panel';

import { OutputSteps } from './output-steps';

type SettingsPanelProps = { className?: string; style?: React.CSSProperties };

/** A layer's name, changed as you type; empty goes back to how it was. */
function LayerName({
  name,
  onChange,
}: {
  name: string;
  onChange: (name: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState(name);
  return (
    <div className="mb-4 grid grid-cols-1 gap-1.5">
      <label htmlFor={id} className="text-xs font-medium">
        Name
      </label>
      <Input
        id={id}
        value={draft}
        maxLength={80}
        className="h-8 rounded-xl text-sm"
        onChange={(event) => {
          setDraft(event.target.value);
          if (event.target.value.trim()) onChange(event.target.value);
        }}
        onBlur={() => {
          if (!draft.trim()) setDraft(name);
        }}
      />
    </div>
  );
}

function Header({
  icon,
  title,
  srSuffix,
  before,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  /** Read after the title; the window is already called Properties. */
  srSuffix?: string;
  /** Before the icon, e.g. a way back to where this came from. */
  before?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <header
      className={cn(
        'sticky top-0 z-10 flex min-h-11 shrink-0 items-center gap-2 border-b bg-sidebar py-1.5 pr-2',
        before ? 'pl-2' : 'pl-4',
      )}
    >
      {before}
      <span className="text-brand [&_svg]:size-4">{icon}</span>
      <h2 className="min-w-0 text-sm font-semibold [overflow-wrap:anywhere]">
        {title}
        {srSuffix ? <span className="sr-only">{srSuffix}</span> : null}
      </h2>
      {children}
    </header>
  );
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-3 px-4 py-4 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-3">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className="min-w-0 text-right font-mono text-xs [overflow-wrap:anywhere]">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The levels of what the selected node shows, under its header. */
function NodeHistogram({ photoId, frame }: { photoId: string; frame: Frame }) {
  return (
    <div className="px-4 pt-4">
      <Histogram photoId={photoId} frame={frame} />
    </div>
  );
}

/** EXIF details of the source file, read after mount. */
function useMetadata(blob: Blob): PhotoMetadata | null {
  const [metadata, setMetadata] = useState<PhotoMetadata | null>(null);
  useEffect(() => {
    let live = true;
    setMetadata(null);
    void readMetadata(blob).then((found) => {
      if (live) setMetadata(found);
    });
    return () => {
      live = false;
    };
  }, [blob]);
  return metadata;
}

function SourceSettings({ photo }: { photo: Photo }) {
  const metadata = useMetadata(photo.source.blob);
  const removing = photo.steps.some(
    (step) => step.toolId === 'remove-metadata',
  );
  return (
    <>
      <Header icon={<ImageIcon />} title="Background">
        <HelpTip label="About the background">
          <p>
            The photo as you opened it, under every layer. Layers never change
            it.
          </p>
        </HelpTip>
      </Header>
      <NodeHistogram photoId={photo.id} frame={sourceFrame(photo)} />
      <Facts
        rows={[
          ['File', photo.name],
          ['Size', formatDimensions(photo.source.width, photo.source.height)],
          ['Format', formatImageType(photo.source.type)],
          ['File size', formatBytes(photo.source.size)],
          ...(metadata?.camera
            ? ([['Camera', metadata.camera]] as [string, string][])
            : []),
          ...(metadata?.taken
            ? ([['Taken', metadata.taken]] as [string, string][])
            : []),
          ...(metadata?.location
            ? ([['Location', 'Included']] as [string, string][])
            : []),
        ]}
      />
      {metadata?.location && !removing ? (
        <div className="mx-4 grid grid-cols-1 gap-2 rounded-xl bg-warning/10 px-3 py-3 text-xs text-warning">
          <p className="flex gap-2 [overflow-wrap:anywhere]">
            <MapPinIcon className="mt-px size-3.5 shrink-0" />
            This file records where the photo was taken. Anyone you send it to
            can see the place.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="justify-self-start"
            onClick={() =>
              usePhotoStore
                .getState()
                .insertStep(photo.id, 'remove-metadata', insertionIndex(photo))
            }
          >
            Remove metadata
          </Button>
        </div>
      ) : null}
    </>
  );
}

function PhotoSettings({ photo }: { photo: Photo }) {
  const results = usePhotoStore((s) => s.results[photo.id]);
  const lab = useLabMode();
  const node = nodeOf(photo, results);

  if (node.kind === 'group') {
    const { group, start, end } = node;
    const Icon =
      (group.toolId ? getTool(group.toolId)?.icon : undefined) ??
      presets.find((preset) => preset.id === group.presetId)?.icon ??
      BookmarkIcon;
    const kind = group.toolId ? 'tool' : 'recipe';
    const store = usePhotoStore.getState();
    return (
      <>
        <Header icon={<Icon />} title={group.name} srSuffix={` ${kind}`}>
          <span className="shrink-0 rounded-md bg-brand/10 px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap text-brand">
            {group.toolId ? 'Tool' : 'Recipe'}
          </span>
        </Header>
        <NodeHistogram photoId={photo.id} frame={node.frame} />
        <div
          className={cn(
            'grid grid-cols-1 gap-3 px-4 py-4',
            !group.enabled && 'opacity-60',
          )}
        >
          <p className="text-sm text-muted-foreground">
            These steps were added together. Pick one to change its settings.
          </p>
          <ol className="grid grid-cols-1 gap-1">
            {photo.steps.slice(start, end + 1).map((step) => {
              const tool = getTool(step.toolId);
              const StepIcon = tool?.icon ?? SlidersHorizontalIcon;
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    onClick={() =>
                      store.select(photo.id, { kind: 'step', stepId: step.id })
                    }
                    className="flex min-h-9 w-full items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    <StepIcon className="size-4 shrink-0 text-muted-foreground" />
                    <span
                      className={cn(
                        'min-w-0 flex-1 [overflow-wrap:anywhere]',
                        !step.enabled && 'line-through opacity-60',
                      )}
                    >
                      {tool?.name ?? 'Unavailable tool'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => store.ungroup(photo.id, group.id)}
            >
              <UngroupIcon data-icon="inline-start" />
              Ungroup steps
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-destructive"
              onClick={() => store.removeGroup(photo.id, group.id)}
            >
              <Trash2Icon data-icon="inline-start" />
              Remove {kind}
            </Button>
          </div>
        </div>
      </>
    );
  }

  if (node.kind === 'step') {
    const { step } = node;
    const tool = getTool(step.toolId);
    if (!tool) {
      return (
        <>
          <Header icon={<SlidersHorizontalIcon />} title="Unavailable tool" />
          <p className="px-4 py-4 text-sm text-muted-foreground">
            This tool is no longer available. Remove the step to continue.
          </p>
        </>
      );
    }
    // A layer's own step: its settings are the layer's, under its name.
    const board = step.toolId === BOARD_TOOL ? boardOf(photo, step) : undefined;
    // Canvas and export steps are the Output's settings: back to it.
    const ofOutput = stepZone(step) !== 'layer';
    return (
      <>
        <Header
          icon={<tool.icon />}
          title={board?.name || tool.name}
          srSuffix={layerKindOf(tool.id) ? ' layer settings' : ' settings'}
          before={
            ofOutput ? (
              <IconButton
                size="icon-xs"
                label="Back to Output"
                icon={<ChevronLeftIcon />}
                onClick={() =>
                  usePhotoStore.getState().select(photo.id, { kind: 'output' })
                }
              />
            ) : null
          }
        >
          {layerKindOf(tool.id) ? (
            <span className="shrink-0 rounded-md bg-brand/10 px-1.5 py-0.5 font-mono text-[11px] whitespace-nowrap text-brand">
              Layer
            </span>
          ) : null}
          <HelpTip label={`About ${tool.name}`}>
            <p>{tool.description}</p>
            <p className="text-muted-foreground">
              Changes apply as you edit and the steps below update. ⌘Z undoes.
            </p>
          </HelpTip>
        </Header>
        <NodeHistogram photoId={photo.id} frame={node.frame} />
        <div className={cn('px-4 py-4', !step.enabled && 'opacity-60')}>
          {board ? (
            <LayerName
              key={board.id}
              name={board.name}
              onChange={(name) =>
                usePhotoStore.getState().renameGroup(photo.id, board.id, name)
              }
            />
          ) : null}
          {/* The levels going into the step, behind a curve as in Lightroom. */}
          <CurveBackdrop.Provider
            value={
              <Histogram
                photoId={photo.id}
                frame={node.input}
                decorative
                className="h-full rounded-none bg-transparent"
              />
            }
          >
            <ToolForm
              tool={tool}
              request={step}
              idPrefix={step.id}
              onChange={(values) =>
                usePhotoStore
                  .getState()
                  .updateStepValues(
                    photo.id,
                    step.id,
                    freeWhereItWas(step, values, node.frame),
                  )
              }
              knobs={step.knobs}
              onKnobsChange={(knobs) =>
                usePhotoStore.getState().setStepKnobs(photo.id, step.id, knobs)
              }
            />
          </CurveBackdrop.Provider>
        </div>
        {lab ? (
          <LayerInspector
            tool={tool}
            request={step}
            idPrefix={step.id}
            onEdit={(path, value) =>
              usePhotoStore
                .getState()
                .editStepProp(photo.id, step.id, path, value)
            }
          />
        ) : null}
      </>
    );
  }

  if (node.kind === 'output') {
    const output = outputOf(photo, results);
    const layers = layerCount(photo);
    const document = results?.document;
    // A PDF output is the file people save; its pages are listed with it.
    const file = document
      ? { type: document.blob.type, size: document.blob.size }
      : output;
    const change = percentChange(photo.source.size, file.size);
    return (
      <>
        <Header icon={<DiamondIcon />} title="Output">
          <HelpTip label="About the output">
            <p>
              The output is what all the layers make together, framed by the
              canvas settings and saved with the export settings below.
            </p>
          </HelpTip>
        </Header>
        <NodeHistogram
          photoId={photo.id}
          frame={inputAt(photo, results, photo.steps.length)}
        />
        <Facts
          rows={[
            ['Size', formatDimensions(output.width, output.height)],
            ['Format', formatImageType(file.type)],
            ...(document
              ? ([['Pages', String(document.pages)]] as [string, string][])
              : []),
            [
              'File size',
              <>
                {formatBytes(file.size)}{' '}
                <span className={change <= 0 ? 'text-success' : 'text-warning'}>
                  ({change > 0 ? '+' : ''}
                  {change}%)
                </span>
              </>,
            ],
            ['Layers shown', `${layers.shown} of ${layers.all}`],
          ]}
        />
        <OutputSteps photo={photo} />
        {results?.note ? (
          <p className="mx-4 rounded-xl bg-warning/10 px-3 py-2 text-xs text-warning">
            {results.note}
          </p>
        ) : null}
        {results?.tiles?.length ? (
          <TileDownloads
            tiles={results.tiles}
            baseName={stripExtension(photo.name)}
          />
        ) : null}
        {lab && photo.steps.length ? (
          <div className="px-4 py-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                void copyToolSnippet(
                  photo.steps.flatMap((request) => {
                    const stepTool = getTool(request.toolId);
                    return stepTool && request.enabled
                      ? [{ tool: stepTool, request }]
                      : [];
                  }),
                )
              }
            >
              <ClipboardCopyIcon data-icon="inline-start" />
              Copy steps as one tool
            </Button>
          </div>
        ) : null}
      </>
    );
  }

  return <SourceSettings photo={photo} />;
}

/** Settings of whatever is selected in Steps: a step's tool settings, or read-only facts. */
export function SettingsPanel({ className, style }: SettingsPanelProps) {
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  return (
    <section
      aria-label="Properties"
      className={cn(
        'flex min-h-0 flex-col bg-sidebar',
        scrollAreaClass,
        className,
      )}
      style={style}
    >
      {photo ? (
        <PhotoSettings photo={photo} />
      ) : (
        <>
          <Header icon={<SlidersHorizontalIcon />} title="Properties" />
          <Empty className="p-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SlidersHorizontalIcon />
              </EmptyMedia>
              <EmptyTitle>Nothing selected</EmptyTitle>
              <EmptyDescription>
                Open a photo and pick a step. Its settings show up here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </>
      )}
    </section>
  );
}
