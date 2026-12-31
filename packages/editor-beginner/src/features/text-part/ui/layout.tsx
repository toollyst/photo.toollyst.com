'use client';

import {
  boxOnPhoto,
  type Step,
  setAreaTypeOptions,
  takeTextOff,
} from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  takeTool,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  AlignVerticalJustifyCenterIcon,
  AlignVerticalJustifyEndIcon,
  AlignVerticalJustifyStartIcon,
  AlignVerticalSpaceAroundIcon,
  CircleDashedIcon,
  FlipVertical2Icon,
  type LucideIcon,
  PenToolIcon,
  SplineIcon,
  SquareDashedIcon,
  UnlinkIcon,
} from 'lucide-react';

import { layerPx } from '../../../shared/model/tools/letters';
import {
  fitText,
  NEXT_BOX,
  type Onto,
  otherSide,
  putRoom,
  TEXT_ONTO,
  textRoom,
  useOnto,
  useTextBox,
} from '../../../shared/model/tools/text-room';
import { stopTyping, useLetters } from '../../../shared/model/tools/typing';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Tile } from './tile';

const COLUMNS = [1, 2, 3, 4] as const;

type Along = 'top' | 'center' | 'bottom' | 'justify';
const DOWN: readonly { align: Along; name: string; icon: LucideIcon }[] = [
  {
    align: 'top',
    name: msg('From the top'),
    icon: AlignVerticalJustifyStartIcon,
  },
  {
    align: 'center',
    name: msg('In the middle'),
    icon: AlignVerticalJustifyCenterIcon,
  },
  {
    align: 'bottom',
    name: msg('At the bottom'),
    icon: AlignVerticalJustifyEndIcon,
  },
  {
    align: 'justify',
    name: msg('Spread to fill'),
    icon: AlignVerticalSpaceAroundIcon,
  },
];

/** How letters stand on a line; the path effects of the engine. */
const STANDS = [
  { effect: 'rainbow', name: msg('Turned with it') },
  { effect: 'skew', name: msg('Slanted') },
  { effect: 'ribbon', name: msg('Kept level') },
  { effect: 'stair', name: msg('Standing upright') },
  { effect: 'gravity', name: msg('To its middle') },
] as const;

/** So many bars as there are columns: what a tile of them looks like. */
const Bars = ({ count }: { count: number }) => (
  <span aria-hidden="true" className="flex h-4 w-5 gap-0.5">
    {Array.from({ length: count }, (_, i) => (
      <span
        // biome-ignore lint/suspicious/noArrayIndexKey: bars alike
        key={i}
        className="flex-1 rounded-[1px] border border-current"
      />
    ))}
  </span>
);

/**
 * Where a text's letters go: in lines, in columns and boxes, on a line or in a
 * shape; and what to do when some of them have no room.
 */
export function Layout({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const frame = layerFrame(photo);
  // Another font takes another room.
  useLetters(photo, step, frame);
  const { on, boxes, hidden } = textRoom(photo, step, frame);
  const { values } = step;
  const store = usePhotoStore.getState();
  const onto = (way: Onto) => {
    stopTyping();
    useOnto.setState({ way });
    takeTool(photo.id, TEXT_ONTO);
  };
  const nextBox = () => {
    stopTyping();
    takeTool(photo.id, NEXT_BOX);
  };
  const columns = Number(values.areaColumns ?? 1);
  const setColumns = (count: number) => {
    // Text that fills its box breaks into lines first, as big as it is.
    const px = boxes.length ? null : layerPx(photo, step);
    putRoom(photo.id, step.id, {
      areaColumns: count,
      ...(count > 1 && boxes.length === 1
        ? { placement: boxOnPhoto(boxes[0]) }
        : {}),
      ...(px
        ? {
            fit: 'wrap',
            size: (100 * px) / Math.min(frame.width, frame.height),
          }
        : {}),
    });
  };
  const repeated = values.repeat === true || values.position !== 'free';
  if (repeated) return null;
  return (
    <section
      aria-label={t('Layout')}
      data-text-layout
      className="grid grid-cols-1 gap-2"
    >
      {hidden ? (
        <div
          role="status"
          data-text-overset={hidden}
          className="grid grid-cols-1 gap-1.5 rounded-lg bg-muted p-2.5"
        >
          <p className="m-0 text-xs [overflow-wrap:anywhere]">
            {t('{count} letters have no room and don’t show.', {
              count: hidden,
            })}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => fitText(photo.id, step.id)}
              className="pointer-coarse:h-11"
            >
              {t('Make it fit')}
            </Button>
            {boxes.length ? (
              <Button
                size="sm"
                variant="outline"
                onClick={nextBox}
                className="pointer-coarse:h-11"
              >
                {t('Go on in a next box')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
      {on === 'line' ? (
        <OnLine photo={photo} step={step} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-0.5">
            <div
              role="toolbar"
              aria-label={t('Columns')}
              className="flex gap-0.5"
            >
              {COLUMNS.map((count) => (
                <Tile
                  key={count}
                  label={
                    count === 1
                      ? t('One column')
                      : t('{count} columns', { count })
                  }
                  pressed={!!boxes.length && columns === count}
                  icon={<Bars count={count} />}
                  onClick={() => setColumns(count)}
                />
              ))}
            </div>
            {boxes.length ? (
              <div
                role="toolbar"
                aria-label={t('Down the box')}
                className="ml-auto flex gap-0.5"
              >
                {DOWN.map(({ align, name, icon: Icon }) => (
                  <Tile
                    key={align}
                    label={t(name)}
                    pressed={(values.areaAlign ?? 'top') === align}
                    icon={<Icon />}
                    onClick={() =>
                      store.edit(photo.id, (now) =>
                        setAreaTypeOptions(now, step.id, { align }),
                      )
                    }
                  />
                ))}
              </div>
            ) : null}
          </div>
          {boxes.length && columns > 1 ? (
            <ValueLine
              id="text-gutter"
              name={t('Between columns')}
              value={Math.round(Number(values.areaGutter ?? 150))}
              unit="%"
              least={0}
              most={2000}
              toSlider={(value) => value / 500}
              fromSlider={(place) => Math.round(place * 50) * 10}
              onChange={(gutter) =>
                store.edit(photo.id, (now) => {
                  const edit = setAreaTypeOptions(now, step.id, { gutter });
                  return edit && { ...edit, key: 'text-gutter', live: true };
                })
              }
            />
          ) : null}
        </>
      )}
      <div className="flex flex-wrap gap-1">
        {on === 'line' ? null : (
          <BarChip onClick={() => onto('line')}>
            <SplineIcon className="size-4" />
            {t('On a line')}
          </BarChip>
        )}
        {on ? (
          <BarChip
            onClick={() =>
              store.edit(photo.id, (now) => takeTextOff(now, step.id))
            }
          >
            <UnlinkIcon className="size-4" />
            {on === 'line'
              ? t('Take it off the line')
              : t('Take it out of the shape')}
          </BarChip>
        ) : (
          <BarChip onClick={() => onto('shape')}>
            <CircleDashedIcon className="size-4" />
            {t('In a shape')}
          </BarChip>
        )}
        {boxes.length && !hidden ? (
          <BarChip onClick={nextBox}>
            <SquareDashedIcon className="size-4" />
            {t('Next text box')}
          </BarChip>
        ) : null}
        {boxes.length > 1 ? (
          <BarChip
            onClick={() => {
              putRoom(photo.id, step.id, { frames: [] });
              useTextBox.setState({ index: 0 });
            }}
          >
            {t('One box again')}
          </BarChip>
        ) : null}
      </div>
    </section>
  );
}

/** A text on a line: where it starts, how its letters stand, on which side and how far off. */
function OnLine({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const { values } = step;
  const put = (how: Record<string, unknown>, key?: string) =>
    putRoom(photo.id, step.id, how, key && `${key}:${step.id}`);
  const effect = values.pathEffect ?? 'rainbow';
  return (
    <>
      <ValueLine
        id="text-start"
        name={t('Starts at')}
        value={Math.round(10 * Number(values.pathStart ?? 0)) / 10}
        unit="%"
        least={0}
        most={100}
        toSlider={(value) => value / 100}
        fromSlider={(place) => Math.round(place * 100)}
        onChange={(pathStart) => put({ pathStart }, 'text-start')}
      />
      <ValueLine
        id="text-off-line"
        name={t('Off the line')}
        value={Math.round(Number(values.baselineShift ?? 0))}
        unit="%"
        both
        least={-1000}
        most={1000}
        toSlider={(value) => value / 100}
        fromSlider={(place) => Math.round(place * 100)}
        onChange={(baselineShift) => put({ baselineShift }, 'text-off-line')}
      />
      <div
        role="toolbar"
        aria-label={t('How the letters stand')}
        className="flex flex-wrap gap-1"
      >
        {STANDS.map(({ effect: each, name }) => (
          <BarChip
            key={each}
            pressed={effect === each}
            onClick={() => put({ pathEffect: each })}
          >
            {t(name)}
          </BarChip>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        <BarChip
          pressed={values.pathFlip === true}
          onClick={() => put(otherSide(photo, step, layerFrame(photo)))}
        >
          <FlipVertical2Icon className="size-4" />
          {t('Other side')}
        </BarChip>
        <BarChip
          onClick={() => {
            stopTyping();
            takeTool(photo.id, 'edit-points');
          }}
        >
          <PenToolIcon className="size-4" />
          {t('Change the line')}
        </BarChip>
      </div>
    </>
  );
}
