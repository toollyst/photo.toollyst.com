'use client';

import { setGrid, setMeasure } from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore, useT } from '@photo/editor';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import {
  firstGrid,
  showGrid,
} from '../../../shared/model/stage/stage-aid-keys';
import { LengthNumber } from '../../../shared/ui/length-number';
import { NamedLine } from '../../../shared/ui/named-line';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { SwitchLine } from '../../../shared/ui/switch-line';

/** The grid: shown, how far apart its lines are, and how each space is cut. */
function GridScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const { edit } = usePhotoStore.getState();
  const { layout } = photo;
  const frame = layerFrame(photo);
  const grid = layout?.grid ?? {
    ...firstGrid(layout?.units, layout?.ppi, frame.width),
    visible: false,
  };
  const set = (change: Partial<typeof grid>) =>
    edit(photo.id, (now) =>
      setGrid(now, { ...grid, visible: true, ...change }),
    );
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="grid grid-cols-1">
        <SwitchLine
          name={t('Show the grid')}
          checked={grid.visible}
          onChange={(next) => showGrid(photo.id, next)}
        />
        <SwitchLine
          name={t('Snap to it, to guides and to layers')}
          checked={layout?.snap !== false}
          onChange={(snap) =>
            edit(photo.id, (now) => setMeasure(now, { snap }))
          }
        />
      </div>
      <div className="grid grid-cols-1">
        <NamedLine name={t('A line every')}>
          <LengthNumber
            photo={photo}
            frame={frame}
            axis="x"
            label={t('A line every')}
            mark=""
            value={grid.every}
            min={1}
            max={Math.max(frame.width, frame.height)}
            onChange={(every) => set({ every })}
            className="w-24"
          />
        </NamedLine>
        <NamedLine name={t('Parts of each space')}>
          <SettledNumber
            label={t('Parts of each space')}
            mark=""
            value={grid.subdivisions}
            min={1}
            max={100}
            onChange={(next) => set({ subdivisions: Math.round(next) })}
            className="w-24"
          />
        </NamedLine>
      </div>
    </div>
  );
}

export const gridScreen: FeatureScreen = { id: 'grid', Screen: GridScreen };
