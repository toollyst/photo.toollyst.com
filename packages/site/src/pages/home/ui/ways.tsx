import { Image } from '@photo/editor/host';
import type { Translate } from '@photo/editor/i18n';
import { cn } from '@photo/ui/lib/utils';
import { AiMark } from '@photo/ui-scene';
import {
  BlendIcon,
  ImageIcon,
  type LucideIcon,
  ShapesIcon,
  SlidersHorizontalIcon,
  TypeIcon,
} from 'lucide-react';

import {
  finalImage,
  layersAt,
  type Sample,
  type SampleLayerKind,
} from '../../../entities/sample';

const ICONS: Record<SampleLayerKind, LucideIcon> = {
  text: TypeIcon,
  shape: ShapesIcon,
  gradient: BlendIcon,
  adjust: SlidersHorizontalIcon,
};

/** A picture of the app's panels, in the page's theme, beside the words about it. */
const PANEL =
  'grid content-start gap-1 rounded-2xl border border-border bg-deep p-2 font-studio text-[13px] text-foreground shadow-[0_24px_60px_-28px_rgb(8_8_11/22%)] dark:shadow-[0_24px_60px_-28px_rgb(8_8_11/60%)]';
/** The panel's look on wide pages only (written out, so the styles are found). */
const WIDE_PANEL =
  'lg:rounded-2xl lg:border lg:border-border lg:bg-deep lg:p-2 lg:shadow-[0_24px_60px_-28px_rgb(8_8_11/22%)] lg:dark:shadow-[0_24px_60px_-28px_rgb(8_8_11/60%)]';
/** The same on phones and tablets only. */
const NARROW_PANEL =
  'max-lg:grid max-lg:content-start max-lg:gap-1 max-lg:rounded-2xl max-lg:border max-lg:border-border max-lg:bg-deep max-lg:p-2 max-lg:shadow-[0_24px_60px_-28px_rgb(8_8_11/22%)] max-lg:dark:shadow-[0_24px_60px_-28px_rgb(8_8_11/60%)]';

/** A setting's row, as All settings draws it: its name, then its value. */
function Setting({
  name,
  value,
  fill,
}: {
  name: string;
  value: string;
  /** A slider's place, 0…1; without it the value is a menu's. */
  fill?: number;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-2.5 py-1.5">
      <span className="whitespace-nowrap text-muted-foreground">{name}</span>
      <span className="font-mono text-xs whitespace-nowrap">{value}</span>
      {fill === undefined ? null : (
        <span className="col-span-2 block h-1 rounded-full bg-foreground/10">
          <span
            className="block h-full rounded-full bg-brand"
            style={{ width: `${fill * 100}%` }}
          />
        </span>
      )}
    </div>
  );
}

/**
 * By hand: the finished picture on the app's stage, its layers under it,
 * one picked, and its settings open beside them, as the app draws them. On
 * phones and tablets the picture stands alone and the layers and settings
 * are one panel under it.
 */
export function HandPanel({ t, sample }: { t: Translate; sample: Sample }) {
  const layers = layersAt(sample, sample.steps.length - 1);
  const picked = layers.find((layer) => layer.kind === 'text') ?? layers[0];
  return (
    <div
      aria-hidden
      className="grid grid-cols-1 gap-3 font-studio text-[13px] text-foreground lg:grid-cols-2"
    >
      <div className={cn('lg:col-span-2 lg:p-3', WIDE_PANEL)}>
        {/* Wide, so the card stands as tall as the one beside it. */}
        <span className="relative block aspect-[16/9] overflow-hidden rounded-xl lg:aspect-[16/7] lg:rounded-lg">
          <Image
            src={finalImage(sample)}
            alt=""
            fill
            unoptimized
            className="object-cover"
          />
        </span>
      </div>
      <div className={cn(NARROW_PANEL, 'lg:contents')}>
        <div className={cn('grid content-start gap-1', WIDE_PANEL)}>
          <span className="px-2.5 pt-1 pb-1.5 text-xs text-muted-foreground">
            {t('Layers')}
          </span>
          {layers.map((layer) => {
            const Icon = ICONS[layer.kind];
            return (
              <span
                key={layer.step}
                className={cn(
                  'flex h-9 items-center gap-2.5 rounded-lg px-2.5 whitespace-nowrap',
                  layer === picked
                    ? 'bg-accent text-foreground'
                    : 'text-muted-foreground',
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                {t(layer.name)}
              </span>
            );
          })}
          <span className="flex h-9 items-center gap-2.5 rounded-lg px-2.5 whitespace-nowrap text-muted-foreground">
            <ImageIcon className="size-3.5 shrink-0" />
            {t('Background')}
          </span>
        </div>
        <div
          className={cn(
            'grid content-start gap-1 max-lg:mt-1 max-lg:border-t max-lg:border-border max-lg:pt-2',
            WIDE_PANEL,
          )}
        >
          <span className="px-2.5 pt-1 pb-1.5 text-xs text-muted-foreground">
            {t('All settings')}
          </span>
          <Setting name={t('Size')} value="14%" fill={0.42} />
          <Setting name={t('Letter spacing')} value="2%" fill={0.55} />
          <Setting name={t('Opacity')} value="100%" fill={1} />
          <Setting name={t('Blend')} value={t('Normal')} />
          <Setting name={t('Mask')} value={t('None')} />
        </div>
      </div>
    </div>
  );
}

/**
 * Or just say it: the request, what the AI said and the tools it called
 * (from the sample's recording), and its edits waiting to be kept.
 */
export function SayPanel({ t, sample }: { t: Translate; sample: Sample }) {
  const said = sample.steps.filter((step) => step.tool.startsWith('add_layer'));
  return (
    <div aria-hidden className={cn(PANEL, 'gap-3 p-4')}>
      <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 [overflow-wrap:anywhere]">
        {t(sample.request)}
      </p>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <AiMark dot={4} />
        {t('AI')}
      </div>
      {said.slice(0, 3).map((step) => (
        <div key={step.name} className="grid gap-1.5">
          <p className="m-0 text-foreground/90 [overflow-wrap:anywhere]">
            {t(step.say)}
          </p>
          <span className="w-fit rounded-md border border-border px-2 py-0.5 font-mono text-[11px] whitespace-nowrap text-muted-foreground">
            {step.tool}
          </span>
        </div>
      ))}
      <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <span className="mr-auto whitespace-nowrap text-muted-foreground">
          {t('Suggest changes')}
        </span>
        <span className="rounded-[10px] border border-border px-3.5 py-1.5 whitespace-nowrap">
          {t('Discard')}
        </span>
        <span className="rounded-[10px] bg-primary px-3.5 py-1.5 whitespace-nowrap text-primary-foreground">
          {t('Keep all')}
        </span>
      </div>
    </div>
  );
}
