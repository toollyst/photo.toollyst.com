'use client';

import {
  dropPieces,
  finishPieces,
  itemsOf,
  msg,
  pressFeature,
  type ReadThing,
  useAimedAt,
  useFinding,
  useHeldTool,
  useModelsNeed,
  usePieces,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { Switch } from '@photo/ui/components/switch';
import { NumberInput } from '@photo/ui-fields';
import {
  ContrastIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
} from 'lucide-react';
import { useEffect, useId, useMemo } from 'react';
import { keysOf } from '../../../shared/lib/stage/drag-on-stage';
import { openOptions, openWorks } from '../../../shared/model/column';
import { BarTile } from '../../../shared/ui/glass';
import { FINDERS, pressFind } from '../model/find';
import { type Fit, setAreaOptions, useAreaTools } from '../model/options';
import { useObjectDrag } from '../model/rub';
import { canClose } from '../model/select';
import { ChangeButtons, DeselectTile } from './change-buttons';
import { FindOptions } from './find-options';
import { FocusReach } from './focus-reach';
import { ObjectDrag, RubButtons } from './rub-options';
import { FINDS, ToolRows } from './tool-rows';

/** What a tool draws with: a box, or an outline bit by bit. */
export type Way = 'rect' | 'ellipse' | 'lasso' | 'polygon' | 'magnetic';

const isBox = (way: Way) => way === 'rect' || way === 'ellipse';

const FITS: { fit: Fit; label: string }[] = [
  { fit: 'free', label: msg('Free') },
  { fit: 'ratio', label: msg('Ratio') },
  { fit: 'size', label: msg('Pixels') },
];

const NUMBER =
  'min-w-0 flex-1 [&>input]:pointer-coarse:h-11 [&>input]:disabled:opacity-50';

/** How a box is held: to a ratio, or in a size of its own. */
function FitRow() {
  const t = useT();
  const { fit, ratio, size } = useAreaTools();
  const at = fit === 'ratio' ? ratio : size;
  const least = fit === 'ratio' ? 0.01 : 1;
  const set = (change: Partial<typeof at>) =>
    setAreaOptions({
      [fit === 'ratio' ? 'ratio' : 'size']: { ...at, ...change },
    });
  return (
    <div className="flex items-center gap-1.5">
      <NativeSelect
        size="sm"
        aria-label={t('Its shape')}
        value={fit}
        onChange={(event) => setAreaOptions({ fit: event.target.value as Fit })}
        className="shrink-0 [&>select]:text-xs pointer-coarse:[&>select]:h-11!"
      >
        {FITS.map((each) => (
          <NativeSelectOption key={each.fit} value={each.fit}>
            {t(each.label)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <fieldset disabled={fit === 'free'} className="contents">
        <NumberInput
          key={`${fit} width`}
          label={t('Width')}
          value={at.width}
          min={least}
          max={300000}
          onChange={(width) => set({ width })}
          className={NUMBER}
        />
        <span
          aria-hidden="true"
          className="shrink-0 text-xs text-muted-foreground"
        >
          {fit === 'ratio' ? ':' : '×'}
        </span>
        <NumberInput
          key={`${fit} height`}
          label={t('Height')}
          value={at.height}
          min={least}
          max={300000}
          onChange={(height) => set({ height })}
          className={NUMBER}
        />
      </fieldset>
    </div>
  );
}

/** How the magnetic lasso looks for an edge. */
function EdgeRow() {
  const t = useT();
  const { width, contrast } = useAreaTools();
  const id = useId();
  const fields = [
    {
      name: t('Width', undefined, 'edge'),
      value: width,
      min: 0.1,
      max: 10,
      step: 0.1,
      set: (next: number) => setAreaOptions({ width: next }),
    },
    {
      name: t('Contrast', undefined, 'edge'),
      value: contrast,
      min: 0,
      max: 100,
      step: 1,
      set: (next: number) => setAreaOptions({ contrast: next }),
    },
  ];
  return (
    <div className="flex items-center gap-1.5">
      {fields.map(({ name, value, min, max, step, set }, index) => (
        <div key={name} className="flex min-w-0 flex-1 items-center gap-1.5">
          <label
            htmlFor={`${id}-${index}`}
            className="text-xs whitespace-nowrap text-muted-foreground"
          >
            {name}
          </label>
          <NumberInput
            id={`${id}-${index}`}
            value={value}
            min={min}
            max={max}
            step={step}
            unit="%"
            onChange={set}
            className={NUMBER}
          />
        </div>
      ))}
    </div>
  );
}

/** Whether something can't be found before the person says so: its model is not here, or it failed. */
function useAsksForModel(photoId: string): boolean {
  const stuck = useFinding(
    ({ now }) =>
      now?.photoId === photoId &&
      (now.stage === 'models' || now.stage === 'failed'),
  );
  const finds = FINDERS[useHeldTool(photoId)];
  const need = useModelsNeed(finds ? itemsOf(finds) : NONE);
  return stuck || need.state === 'missing' || need.state === 'failed';
}
const NONE: readonly string[] = [];

/** Lets the points go, or closes them. */
function OutlineRow({ photoId }: { photoId: string }) {
  const t = useT();
  const pieces = usePieces(photoId);
  const ready = useMemo(() => canClose(photoId, pieces), [photoId, pieces]);
  return (
    <div className="flex justify-end gap-2">
      <Button
        size="sm"
        variant="ghost"
        className="pointer-coarse:h-11"
        disabled={!pieces.length}
        onClick={() => dropPieces(photoId)}
      >
        {t('Discard points')}
      </Button>
      <Button
        size="sm"
        className="pointer-coarse:h-11"
        disabled={!ready}
        onClick={() => finishPieces(photoId)}
      >
        {t('Done')}
      </Button>
    </div>
  );
}

/** The options of a tool that finds: the ways to select, how it combines, then its own. */
export const FinderOptions = ({
  photoId,
  thing,
}: {
  photoId: string;
  thing: ReadThing;
}) => (
  <div className="grid grid-cols-1 gap-3">
    <ToolRows photoId={photoId} finds={thing} />
    <FinderChange photoId={photoId} thing={thing} />
    <FindOptions photoId={photoId} thing={thing} />
    <FocusReach photoId={photoId} />
  </div>
);

/** How what is found changes the selection: a brush adds or takes away, as every brush does. With the object tool, whether it is one. */
function FinderChange({
  photoId,
  thing,
}: {
  photoId: string;
  thing: ReadThing;
}) {
  const paints = useObjectDrag((s) => s.paints);
  if (thing !== 'object') return <ChangeButtons photoId={photoId} />;
  return (
    <div className="flex flex-wrap items-center justify-between gap-1">
      {paints ? (
        <RubButtons photoId={photoId} />
      ) : (
        <ChangeButtons photoId={photoId} />
      )}
      <ObjectDrag />
    </div>
  );
}

/**
 * The options of one that draws: the ways to select, what the next shape
 * does to the selection, its edge, then what is the tool's own, in as much
 * room whichever tool it is.
 */
export function AreaOptions({ photoId, way }: { photoId: string; way: Way }) {
  const t = useT();
  const smooth = useAreaTools((s) => s.smooth);
  const id = useId();
  return (
    <div className="grid grid-cols-1 gap-3">
      <ToolRows photoId={photoId} finds={null} />
      <ChangeButtons photoId={photoId} />
      <div className="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
        <label
          htmlFor={id}
          className="flex-1 text-(length:--text-ui) whitespace-nowrap"
        >
          {t('Smooth edge')}
        </label>
        <Switch
          id={id}
          checked={smooth}
          // Its sides lie between pixels: there is nothing to smooth.
          disabled={way === 'rect'}
          onCheckedChange={(on) => setAreaOptions({ smooth: on })}
        />
      </div>
      <div className="grid min-h-19 grid-cols-1 content-start gap-3 pointer-coarse:min-h-25">
        {isBox(way) ? <FitRow /> : null}
        {way === 'magnetic' ? <EdgeRow /> : null}
        {isBox(way) ? null : <OutlineRow photoId={photoId} />}
      </div>
      <FocusReach photoId={photoId} />
    </div>
  );
}

/** The same in a phone's row, the rest of its options in a sheet: up by itself when a model is asked for. */
export function AreaRow({ photoId }: { photoId: string }) {
  const t = useT();
  const selected = !!useAimedAt(photoId)?.area;
  const tile = 'shrink-0 pointer-coarse:size-11';
  const asks = useAsksForModel(photoId);
  useEffect(() => {
    if (asks) openOptions(photoId);
  }, [asks, photoId]);
  return (
    <>
      <ChangeButtons photoId={photoId} />
      {FINDS.map(({ thing, name, icon: Icon }) => (
        <BarTile
          key={thing}
          data-find={thing}
          label={t(name)}
          onClick={(event) => void pressFind(photoId, thing, keysOf(event))}
          icon={<Icon className="size-4" />}
          className={tile}
        />
      ))}
      <BarTile
        label={t('Options')}
        onClick={() => openOptions(photoId)}
        icon={<SlidersHorizontalIcon className="size-4" />}
        className={tile}
      />
      <BarTile
        label={t('Invert selection')}
        disabled={!selected}
        onClick={() => pressFeature(photoId, 'invert-area')}
        icon={<ContrastIcon className="size-4" />}
        className={tile}
      />
      <DeselectTile photoId={photoId} />
    </>
  );
}

/** Opens what can be done with what is selected, over the row: it stays beside Done. */
export function AreaWorksButton({ photoId }: { photoId: string }) {
  const t = useT();
  const selected = !!useAimedAt(photoId)?.area;
  const waiting = usePieces(photoId).length > 0;
  return (
    <Button
      size="sm"
      variant="outline"
      data-area-works
      aria-label={t('Use the selection')}
      disabled={!selected || waiting}
      onClick={() => openWorks(photoId)}
      className="shrink-0 px-2.5 pointer-coarse:h-11"
    >
      {t('Use')}
    </Button>
  );
}

/** What of the row stays beside Done: a finger has no Escape. */
export function AreaRowEnd({ photoId }: { photoId: string }) {
  const t = useT();
  const waiting = usePieces(photoId).length > 0;
  return (
    <>
      <BarTile
        label={t('Discard points')}
        disabled={!waiting}
        onClick={() => dropPieces(photoId)}
        icon={<RotateCcwIcon className="size-4" />}
        className="shrink-0 pointer-coarse:size-11"
      />
      <AreaWorksButton photoId={photoId} />
    </>
  );
}
