'use client';

import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import type { PerspectivePlane } from '@photo/engine';
import {
  Grid2x2XIcon,
  PanelLeftIcon,
  PanelRightIcon,
  RotateCcwIcon,
  SquareSplitVerticalIcon,
} from 'lucide-react';
import { useId } from 'react';

import { WALLS } from '../../../shared/model/tools/three-d';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ToolMenu, ToolSwitch } from '../../../shared/ui/tool-switch';
import { Says } from '../../../shared/ui/ways';
import {
  gridOf,
  laidOf,
  layOn,
  mostCell,
  putCell,
  putGrid,
  takeOffWall,
} from '../model/walls';

const RESHAPING = {
  group: 'reshape',
  label: msg('Reshaping tools'),
} as const;

const POINTS = [
  { points: 1, name: msg('1 point') },
  { points: 2, name: msg('2 points') },
  { points: 3, name: msg('3 points') },
] as const;

/** The planes, as they stand on the photo; seen straight on, one wall faces the eye. */
const PLANES: readonly {
  plane: PerspectivePlane;
  name: string;
  straight: string;
  icon: typeof PanelLeftIcon;
}[] = [
  {
    plane: 'left',
    name: msg('Left wall'),
    straight: msg('Front wall'),
    icon: PanelLeftIcon,
  },
  {
    plane: 'right',
    name: msg('Right wall'),
    straight: msg('Side wall'),
    icon: PanelRightIcon,
  },
  {
    plane: 'floor',
    name: msg('Floor'),
    straight: msg('Floor'),
    icon: SquareSplitVerticalIcon,
  },
];

const usePhotoOf = (photoId: string) => usePhotoStore((s) => s.photos[photoId]);

/** The walls and the floor: a press lays the selected layer on one, or takes it off the one it is on. */
function Planes({ photo }: { photo: Photo }) {
  const t = useT();
  const laid = laidOf(photo);
  const { points } = gridOf(photo);
  return PLANES.map(({ plane, name, straight, icon: Icon }) => (
    <BarChip
      key={plane}
      data-lay-on={plane}
      disabled={!laid}
      pressed={laid?.on?.plane === plane}
      onClick={() => {
        if (laid?.on?.plane !== plane) layOn(photo.id, plane);
      }}
      className="shrink-0"
    >
      <Icon className="size-4" />
      {t(points === 1 ? straight : name)}
    </BarChip>
  ));
}

/** The grid's walls, and the layer laid on them, in the column. */
export function WallsOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const photo = usePhotoOf(photoId);
  if (!photo) return null;
  const grid = gridOf(photo);
  const laid = laidOf(photo);
  const most = mostCell(grid);
  return (
    <div className="grid grid-cols-1 gap-3">
      <ToolSwitch photoId={photoId} tool={WALLS} {...RESHAPING} />
      <Says>
        {t(
          'Drag the grid’s round corners onto the corners of the walls, then drag a layer onto a wall: it goes along it, and stays a layer.',
        )}
      </Says>
      <fieldset
        aria-label={t('Vanishing points')}
        className="m-0 grid min-w-0 grid-cols-3 gap-1 border-0 p-0"
      >
        {POINTS.map(({ points, name }) => (
          <BarChip
            key={points}
            data-grid-points={points}
            pressed={grid.points === points}
            onClick={() => {
              if (grid.points !== points) putGrid(photoId, { points });
            }}
            className="min-w-0 justify-center"
          >
            {t(name)}
          </BarChip>
        ))}
      </fieldset>
      <ValueLine
        id={`${id}-cell`}
        name={t('Cell size')}
        unit="px"
        value={Math.round(grid.cell)}
        least={2}
        most={most}
        toSlider={(px) => px / most}
        fromSlider={(at) => Math.max(2, Math.round(at * most))}
        onChange={(px) => putCell(photoId, px)}
      />
      <fieldset
        aria-label={t('Lay the layer on')}
        className="m-0 flex min-w-0 flex-wrap gap-1 border-0 p-0"
      >
        <Planes photo={photo} />
      </fieldset>
      <div className="flex flex-wrap gap-1">
        <BarChip
          data-off-wall
          disabled={!laid?.on}
          onClick={() => laid && takeOffWall(photoId, laid.stepId)}
        >
          <Grid2x2XIcon />
          {t('Take it off the wall')}
        </BarChip>
        <BarChip
          data-grid-reset
          disabled={!photo.layout?.perspective}
          onClick={() => putGrid(photoId, null)}
        >
          <RotateCcwIcon />
          {t('Reset the grid')}
        </BarChip>
      </div>
    </div>
  );
}

/** The same in a phone's row. */
export function WallsRow({ photoId }: { photoId: string }) {
  const photo = usePhotoOf(photoId);
  if (!photo) return null;
  return (
    <>
      <ToolMenu photoId={photoId} tool={WALLS} {...RESHAPING} brief />
      <Planes photo={photo} />
    </>
  );
}
