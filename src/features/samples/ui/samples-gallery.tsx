'use client';

import type { PresetDefinition } from '@photo/engine';
import { getTool, presets } from '@photo/tools';
import { ImageIcon } from 'lucide-react';
import Image from 'next/image';
import { useCallback, useEffect, useState } from 'react';

import {
  formatBytes,
  formatDimensions,
  formatImageType,
} from '@/src/shared/lib/format';
import { cn } from '@/src/shared/lib/utils';
import { Skeleton } from '@/src/shared/ui/shadcn/skeleton';

import { openSample } from '../lib/open-sample';
import { renderPresetSample, type SampleResult } from '../lib/render-preset';
import { sampleImage } from '../lib/sample-image';

type Rendered = { result?: SampleResult; failed?: boolean };

/** Renders once the sample (or a preset's version of it) is ready. */
function useRendered(render: () => Promise<SampleResult>): Rendered {
  const [state, setState] = useState<Rendered>({});
  useEffect(() => {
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

const stepNames = (preset: PresetDefinition) =>
  preset.steps
    .map((step) => getTool(step.toolId)?.name ?? 'Unavailable tool')
    .join(' → ');

function Preview({ state, alt }: { state: Rendered; alt: string }) {
  return (
    <span className="relative block aspect-4/3 overflow-hidden rounded-xl bg-checkerboard">
      {state.result ? (
        <Image
          src={state.result.url}
          alt={alt}
          fill
          unoptimized
          className="object-contain"
        />
      ) : state.failed ? (
        <span className="absolute inset-0 grid place-items-center px-3 text-center text-xs text-muted-foreground">
          Couldn’t render this preset
        </span>
      ) : (
        <Skeleton className="absolute inset-0 rounded-none" />
      )}
    </span>
  );
}

function Facts({ state }: { state: Rendered }) {
  const { result } = state;
  return (
    <span className="block px-1 font-mono text-[11px] whitespace-nowrap text-muted-foreground">
      {result
        ? `${formatDimensions(result.width, result.height)} · ${formatImageType(result.type)} · ${formatBytes(result.size)}`
        : state.failed
          ? 'Not rendered'
          : 'Rendering…'}
    </span>
  );
}

const cardClass =
  'relative grid min-w-0 grid-cols-1 content-start gap-2 rounded-2xl border p-2 pb-2.5';

/** The whole card opens the sample: the name's button stretches over it. */
function PresetCard({ preset }: { preset: PresetDefinition }) {
  const render = useCallback(() => renderPresetSample(preset), [preset]);
  const state = useRendered(render);
  return (
    <li
      className={cn(
        cardClass,
        'bg-card transition-colors hover:border-brand/50 hover:bg-brand/5 has-focus-visible:ring-2 has-focus-visible:ring-ring/40',
      )}
    >
      <Preview state={state} alt={`The sample photo after ${preset.name}`} />
      <h2 className="px-1 text-sm font-medium">
        <button
          type="button"
          aria-label={`Open the sample with ${preset.name}`}
          onClick={() => void openSample(preset)}
          className="flex min-w-0 items-center gap-1.5 text-left outline-none after:absolute after:inset-0 after:rounded-2xl"
        >
          <preset.icon className="size-4 shrink-0 text-muted-foreground" />
          <span className="whitespace-nowrap">{preset.name}</span>
        </button>
      </h2>
      <p className="px-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {stepNames(preset)}
      </p>
      <Facts state={state} />
    </li>
  );
}

/**
 * The Samples tab: one photo drawn in code, run through every built-in preset
 * by the real engine. Nothing here is saved; a card opens it as a photo.
 */
export function SamplesGallery() {
  const source = useRendered(renderOriginal);
  return (
    <article className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 px-4 py-8 lg:px-8 lg:py-10">
      <header className="grid grid-cols-1 gap-2">
        <h1 className="font-heading text-2xl font-bold tracking-tight lg:text-3xl">
          What each preset does
        </h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          One sample photo, run through every preset in your browser. Pick one
          to open it with its steps, then change anything.
        </p>
      </header>
      <ul
        aria-label="Preset samples"
        className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3"
      >
        <li className={cn(cardClass, 'border-dashed')}>
          <Preview state={source} alt="The sample photo before any preset" />
          <h2 className="flex min-w-0 items-center gap-1.5 px-1 text-sm font-medium">
            <ImageIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="whitespace-nowrap">Original</span>
          </h2>
          <p className="px-1 text-xs text-muted-foreground">No steps</p>
          <Facts state={source} />
        </li>
        {presets.map((preset) => (
          <PresetCard key={preset.id} preset={preset} />
        ))}
      </ul>
    </article>
  );
}
