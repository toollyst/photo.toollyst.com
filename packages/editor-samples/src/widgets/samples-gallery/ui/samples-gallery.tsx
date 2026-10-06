'use client';

import {
  formatBytes,
  formatDimensions,
  formatImageType,
  msg,
  percentChange,
  SAMPLE_SECTIONS,
  type SampleUse,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import {
  defaultValues,
  hasHeavyLayer,
  materialize,
  type PresetDefinition,
} from '@photo/engine';
import { getTool, presets, withCompanions } from '@photo/engine-tools';
import { Skeleton } from '@photo/ui/components/skeleton';
import { cn } from '@photo/ui/lib/utils';
import { HelpTip } from '@photo/ui-fields';
import { ImageIcon, LayersIcon, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { openSample } from '../lib/open-sample';
import { renderPresetSample, type SampleResult } from '../lib/render-preset';
import { sampleImage } from '../lib/sample-image';
import { stepRecipe } from '../lib/step-recipe';

type Rendered = {
  result?: SampleResult;
  failed?: boolean;
  /** Not rendered here: the preset runs a model, so it runs when opened. */
  idle?: boolean;
};

/** Whether a preset runs a model, which the tab never starts unasked. */
const isHeavy = (preset: PresetDefinition) =>
  preset.steps.some((step) => {
    const tool = getTool(step.toolId);
    return (
      !!tool &&
      hasHeavyLayer(
        materialize(tool, {
          toolId: tool.id,
          values: { ...defaultValues(tool), ...step.values },
        }),
      )
    );
  });

/** Renders once the sample (or a preset's version of it) is ready. `null` renders nothing. */
function useRendered(render: (() => Promise<SampleResult>) | null): Rendered {
  const [state, setState] = useState<Rendered>(render ? {} : { idle: true });
  useEffect(() => {
    if (!render) return;
    let live = true;
    render().then(
      (result) => live && setState({ result }),
      () => live && setState({ failed: true }),
    );
    return () => {
      live = false;
    };
  }, [render]);
  return state;
}

async function original(): Promise<SampleResult> {
  const blob = await sampleImage();
  const bitmap = await createImageBitmap(blob);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return {
    url: URL.createObjectURL(blob),
    ...size,
    type: blob.type,
    size: blob.size,
  };
}
let originalResult: Promise<SampleResult> | null = null;
const renderOriginal = () => {
  originalResult ??= original();
  return originalResult;
};

const chipClass =
  'inline-flex items-center rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10.5px] whitespace-nowrap text-muted-foreground';

/** The picture, with where it's used as a tag in the corner. */
const badgeClass =
  'absolute rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-sm backdrop-blur';

/**
 * The picture, with where it's used as a tag in the corner. With `before`, the
 * left half shows the original, so the change itself is what you see.
 */
function Preview({
  state,
  alt,
  tag,
  before,
}: {
  state: Rendered;
  alt: string;
  tag: string;
  before?: string;
}) {
  const t = useT();
  // An example comes over the network and can fail to load; never show a
  // broken image with its alt text spilling over the card.
  const [broken, setBroken] = useState<string | null>(null);
  const url = state.result?.url;
  return (
    <span className="relative block aspect-4/3 overflow-hidden rounded-xl bg-checkerboard">
      {url && broken === url ? (
        <span className="absolute inset-0 grid place-items-center px-3 text-center text-xs text-muted-foreground">
          {t('Couldn’t load this example')}
        </span>
      ) : url ? (
        <>
          <Image
            src={url}
            alt={alt}
            fill
            unoptimized
            className="object-contain"
            onError={() => setBroken(url)}
          />
          {before ? (
            <>
              <span className="absolute inset-0 [clip-path:inset(0_50%_0_0)]">
                <Image
                  src={before}
                  alt=""
                  fill
                  unoptimized
                  className="object-contain"
                />
              </span>
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-1/2 w-px bg-background/90"
              />
              <span className={cn(badgeClass, 'bottom-2 left-2')}>
                {t('Before')}
              </span>
              <span className={cn(badgeClass, 'right-2 bottom-2')}>
                {t('After')}
              </span>
            </>
          ) : null}
        </>
      ) : state.failed ? (
        <span className="absolute inset-0 grid place-items-center px-3 text-center text-xs text-muted-foreground">
          {t('Couldn’t render this recipe')}
        </span>
      ) : state.idle ? (
        <span className="absolute inset-0 grid place-items-center px-3 text-center text-xs text-muted-foreground">
          {t('Open to try it on the sample')}
        </span>
      ) : (
        <Skeleton className="absolute inset-0 rounded-none" />
      )}
      <span className={cn(badgeClass, 'top-2 left-2')}>{tag}</span>
    </span>
  );
}

/** Size, format and file size as chips. Same row height while rendering. */
function Specs({ state, from }: { state: Rendered; from?: number }) {
  const t = useT();
  const { result } = state;
  if (!result) {
    return (
      <span className="flex gap-1">
        <span className={chipClass}>
          {state.failed
            ? t('Not rendered')
            : state.idle
              ? t('Runs when opened')
              : t('Rendering…')}
        </span>
      </span>
    );
  }
  const change = from === undefined ? null : percentChange(from, result.size);
  return (
    <ul aria-label={t('Output')} className="flex flex-wrap gap-1">
      <li className={chipClass}>
        {formatDimensions(result.width, result.height)}
      </li>
      <li className={chipClass}>{formatImageType(result.type)}</li>
      <li className={chipClass}>{formatBytes(result.size)}</li>
      {change === null ? null : (
        <li
          className={cn(
            chipClass,
            change <= 0
              ? 'bg-success/10 text-success'
              : 'bg-warning/10 text-warning',
          )}
        >
          {change > 0 ? '+' : ''}
          {change}%
        </li>
      )}
    </ul>
  );
}

/** A preset step as its tool and how it is set, e.g. "Highlights & Shadows · Shadows +60". */
function StepRecipe({
  toolId,
  values,
}: {
  toolId: string;
  values?: Record<string, unknown>;
}) {
  const t = useT();
  const tool = getTool(toolId);
  if (!tool) return t('Unavailable tool');
  return (
    <>
      {t(tool.name)}
      <span className="text-muted-foreground">
        {' · '}
        {stepRecipe(tool, values, t) || t('default settings')}
      </span>
    </>
  );
}

const cardClass =
  'relative flex min-w-0 flex-col gap-2 rounded-2xl border bg-card p-2 pb-2.5';

/** The whole card opens the sample: the title's button stretches over it. */
function UseCard({
  preset,
  use,
  sourceSize,
  before,
  quick,
}: {
  preset: PresetDefinition;
  use?: SampleUse;
  sourceSize?: number;
  /** The original's URL, shown on the left half. */
  before?: string;
  quick: boolean;
}) {
  const t = useT();
  const example = use?.example;
  const render = useCallback(() => renderPresetSample(preset), [preset]);
  const rendered = useRendered(example || isHeavy(preset) ? null : render);
  // An example was made ahead, from a photo of its own.
  const state: Rendered = example
    ? { result: { url: example.preview, ...example.output } }
    : rendered;
  const title = t(use?.title ?? preset.name);
  const name = t(preset.name);
  return (
    <li
      className={cn(
        cardClass,
        'transition-colors hover:border-brand/50 hover:bg-brand/5 has-focus-visible:ring-2 has-focus-visible:ring-ring/40',
      )}
    >
      <Preview
        state={state}
        alt={
          example
            ? t('An example photo after {name}', { name })
            : before
              ? t('The sample photo before and after {name}', { name })
              : t('The sample photo after {name}', { name })
        }
        tag={t(use?.tag ?? msg('Recipe'))}
        before={example ? undefined : before}
      />
      <div className="grid grid-cols-1 gap-0.5 px-1">
        <h3 className="text-sm font-semibold">
          <button
            type="button"
            onClick={() => void openSample(preset, example?.source, { quick })}
            className="text-left outline-none after:absolute after:inset-0 after:rounded-2xl"
          >
            {title}
          </button>
        </h3>
        <p className="text-xs text-muted-foreground">
          {t(use?.tip ?? preset.description)}
        </p>
      </div>
      <div className="px-1">
        <Specs state={state} from={example ? example.sourceSize : sourceSize} />
      </div>
      <div className="mt-auto flex min-w-0 items-center gap-1.5 border-t px-1 pt-2 text-xs">
        <preset.icon className="size-3.5 shrink-0 text-brand" />
        <span className="font-medium whitespace-nowrap">{name}</span>
        <span className="whitespace-nowrap text-muted-foreground">
          {preset.steps.length === 1
            ? t('1 layer')
            : t('{count} layers', { count: preset.steps.length })}
        </span>
        {/* Above the card's stretched button, so it can be hovered. */}
        <HelpTip
          label={t('Steps in {name}', { name })}
          className="relative z-10 ml-auto"
        >
          <ol className="grid list-inside list-decimal gap-1">
            {withCompanions(preset.steps).map((step, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: steps never reorder here.
              <li key={index}>
                <StepRecipe toolId={step.toolId} values={step.values} />
              </li>
            ))}
          </ol>
        </HelpTip>
      </div>
    </li>
  );
}

type Section = {
  id: string;
  title: string;
  icon: LucideIcon;
  compare?: boolean;
  cards: { preset: PresetDefinition; use?: SampleUse }[];
};

/** Presets grouped by where the result goes; any preset not placed yet comes last. */
function sections(): Section[] {
  const byId = new Map(presets.map((preset) => [preset.id, preset]));
  const placed = new Set<string>();
  const out: Section[] = SAMPLE_SECTIONS.map((section) => ({
    id: section.id,
    title: section.title,
    icon: section.icon,
    compare: section.compare,
    cards: section.uses.flatMap((use) => {
      const preset = byId.get(use.presetId);
      if (!preset) return [];
      placed.add(preset.id);
      return [{ preset, use }];
    }),
  }));
  const rest = presets.filter((preset) => !placed.has(preset.id));
  if (rest.length) {
    out.push({
      id: 'more',
      title: msg('More recipes'),
      icon: LayersIcon,
      cards: rest.map((preset) => ({ preset })),
    });
  }
  return out.filter((section) => section.cards.length);
}

const gridClass = 'grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3';

/**
 * The Samples tab: one photo drawn in code, finished by every built-in preset
 * for the job it's made for. Nothing here is saved; a card opens it as a photo.
 */
/** `quick`: the sample opens wearing its recipe as Quick view's own. */
export function SamplesGallery({ quick = false }: { quick?: boolean }) {
  const t = useT();
  const source = useRendered(renderOriginal);
  return (
    <article className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-8 px-4 py-8 lg:px-8 lg:py-10">
      <header className="grid grid-cols-1 gap-4">
        <div className="grid grid-cols-1 gap-1.5">
          <h1 className="font-heading text-2xl font-bold tracking-tight lg:text-3xl">
            {t('Where to use each recipe')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t(
              'Sample photos, ready for real jobs. Open a card to see its steps.',
            )}
          </p>
        </div>
        <ul aria-label={t('Sample photo')} className={gridClass}>
          <li className={cn(cardClass, 'border-dashed bg-transparent')}>
            <Preview
              state={source}
              alt={t('The sample photo before any recipe')}
              tag={t('Original')}
            />
            <h2 className="flex min-w-0 items-center gap-1.5 px-1 text-sm font-semibold">
              <ImageIcon className="size-4 shrink-0 text-muted-foreground" />
              {t('Sample photo')}
            </h2>
            <div className="px-1">
              <Specs state={source} />
            </div>
          </li>
        </ul>
      </header>
      {sections().map((section) => (
        <section
          key={section.id}
          aria-labelledby={`samples-${section.id}`}
          className="grid grid-cols-1 gap-3"
        >
          <h2
            id={`samples-${section.id}`}
            className="flex items-center gap-2 font-heading text-lg font-semibold"
          >
            <span className="grid size-7 place-items-center rounded-lg bg-brand/10 text-brand">
              <section.icon className="size-4" />
            </span>
            {t(section.title)}
            <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
              {section.cards.length}
            </span>
          </h2>
          <ul aria-label={t(section.title)} className={gridClass}>
            {section.cards.map(({ preset, use }) => (
              <UseCard
                key={preset.id}
                preset={preset}
                use={use}
                sourceSize={source.result?.size}
                before={section.compare ? source.result?.url : undefined}
                quick={quick}
              />
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
