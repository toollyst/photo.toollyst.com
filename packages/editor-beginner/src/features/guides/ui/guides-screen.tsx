'use client';

import {
  addGuides,
  addSlants,
  allGuides,
  artboardsOf,
  type GuideLayout,
  guideAngle,
  guidePlace,
  guidesFromLayers,
  layerBounds,
  layoutGuides,
  moveGuide,
  removeGuides,
  setGuide,
  setMeasure,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  setStageAids,
  useLiveForm,
  usePhotoStore,
  usePicked,
  useStageAids,
  useT,
} from '@photo/editor';
import { IconButton } from '@photo/ui-fields';
import {
  SeparatorHorizontalIcon,
  SeparatorVerticalIcon,
  SlashIcon,
  SquareDashedIcon,
  Trash2Icon,
} from 'lucide-react';
import { useState } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { selectedLayers } from '../../../shared/model/layer-actions';
import { BarChip } from '../../../shared/ui/glass';
import { LengthNumber } from '../../../shared/ui/length-number';
import { NamedLine } from '../../../shared/ui/named-line';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { SwitchLine } from '../../../shared/ui/switch-line';
import { AngleNumber } from './guide-hand';

const HEAD = 'm-0 text-xs font-medium whitespace-nowrap';

/** The guides: shown, held still, laid out in columns and rows, made of what is selected, each by its number. */
function GuidesScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const { rulers, guides: shown, locked } = useStageAids();
  const { edit } = usePhotoStore.getState();
  const guides = allGuides(photo);
  const frame = layerFrame(photo);
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : null));
  const layers = selectedLayers(photo, picked?.length ? picked : null);
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="grid grid-cols-1">
        <SwitchLine
          name={t('Rulers')}
          checked={rulers}
          onChange={(next) => setStageAids({ rulers: next })}
        />
        <SwitchLine
          name={t('Show guides')}
          checked={shown}
          onChange={(next) => setStageAids({ guides: next })}
        />
        <SwitchLine
          name={t('Keep them where they are')}
          checked={locked}
          onChange={(next) => setStageAids({ locked: next })}
        />
        <SwitchLine
          name={t('Snap to them and to layers')}
          checked={photo.layout?.snap !== false}
          onChange={(snap) =>
            edit(photo.id, (now) => setMeasure(now, { snap }))
          }
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        <BarChip
          data-guide-add="x"
          onClick={() =>
            edit(photo.id, (now) =>
              addGuides(now, [{ axis: 'x', at: Math.round(frame.width / 2) }]),
            )
          }
        >
          <SeparatorVerticalIcon className="size-4" />
          {t('Upright guide')}
        </BarChip>
        <BarChip
          data-guide-add="y"
          onClick={() =>
            edit(photo.id, (now) =>
              addGuides(now, [{ axis: 'y', at: Math.round(frame.height / 2) }]),
            )
          }
        >
          <SeparatorHorizontalIcon className="size-4" />
          {t('Level guide')}
        </BarChip>
        <BarChip
          data-guide-add="slant"
          onClick={() =>
            edit(photo.id, (now) =>
              addSlants(now, [
                { x: frame.width / 2, y: frame.height / 2, angle: -45 },
              ]),
            )
          }
        >
          <SlashIcon className="size-4" />
          {t('Slanted guide')}
        </BarChip>
        <BarChip
          disabled={!layers.length}
          onClick={() =>
            edit(photo.id, (now) => guidesFromLayers(now, frame, layers))
          }
        >
          <SquareDashedIcon className="size-4" />
          {t('Round the selected layers')}
        </BarChip>
      </div>
      <Divided photo={photo} layers={layers} />
      {guides.length ? (
        <section
          aria-label={t('Guides')}
          className="grid grid-cols-1 gap-1"
          data-guide-list={guides.length}
        >
          <div className="flex items-center justify-between">
            <h3 className={HEAD}>{t('Guides')}</h3>
            <BarChip
              onClick={() => edit(photo.id, (now) => removeGuides(now, null))}
            >
              {t('Remove all')}
            </BarChip>
          </div>
          {guides.map((guide) => {
            const { id } = guide;
            const { axis, through } = guidePlace(guide, frame);
            const angle = guideAngle(guide);
            return (
              <div key={id} className="flex items-center gap-1">
                <LengthNumber
                  photo={photo}
                  frame={frame}
                  axis={axis}
                  place
                  label={
                    axis === 'x'
                      ? t('Across', undefined, 'place')
                      : t('Down', undefined, 'place')
                  }
                  mark={axis === 'x' ? 'X' : 'Y'}
                  value={through[axis]}
                  min={-1e6}
                  max={1e6}
                  onChange={(px) =>
                    edit(photo.id, (now) =>
                      'axis' in guide
                        ? moveGuide(now, id, px)
                        : setGuide(
                            now,
                            id,
                            { ...through, [axis]: px },
                            angle,
                            'move',
                          ),
                    )
                  }
                  className="flex-1"
                />
                <AngleNumber
                  angle={angle}
                  onChange={(turn) =>
                    edit(photo.id, (now) => setGuide(now, id, through, turn))
                  }
                />
                <IconButton
                  label={t('Remove the guide')}
                  onClick={() =>
                    edit(photo.id, (now) => removeGuides(now, [id]))
                  }
                  icon={<Trash2Icon className="size-3.5" />}
                  className="size-7 pointer-coarse:size-11"
                />
              </div>
            );
          })}
        </section>
      ) : (
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Drag out of a ruler onto the photo for a guide, and back onto it to take it away.',
          )}
        </p>
      )}
    </div>
  );
}

type Within = 'photo' | 'artboard' | 'layers';

const NONE = { columns: 0, rows: 0, gutter: 0, margin: 0 };

/** Columns and rows with room between them and round them: seen on the photo as each is set, one undo. */
function Divided({
  photo,
  layers,
}: {
  photo: Photo;
  layers: readonly string[];
}) {
  const t = useT();
  const frame = layerFrame(photo);
  const [set, setSet] = useState(NONE);
  const [asked, setAsked] = useState<Within>('photo');
  const lay = useLiveForm(photo, 'guides');
  const boards = artboardsOf(photo)?.boards ?? [];
  const places: { within: Within; name: string }[] = [
    { within: 'photo', name: t('Photo') },
    ...(boards.length
      ? [{ within: 'artboard' as const, name: t('Each artboard') }]
      : []),
    ...(layers.length
      ? [
          {
            within: 'layers' as const,
            name: t('What is selected', undefined, 'within'),
          },
        ]
      : []),
  ];
  const within = places.some((each) => each.within === asked) ? asked : 'photo';
  const change = (next: Partial<typeof NONE>, where = within) => {
    const now = { ...set, ...next };
    setSet(now);
    lay((start) => {
      const { columns, rows, gutter, margin } = now;
      const side = {
        top: margin,
        right: margin,
        bottom: margin,
        left: margin,
      };
      const boxes: GuideLayout['within'][] =
        where === 'artboard'
          ? (artboardsOf(start)?.boards ?? [])
          : where === 'layers'
            ? [around(layerBounds(start, frame, layers).map(({ box }) => box))]
            : [undefined];
      let made: ReturnType<typeof layoutGuides> = null;
      for (const box of boxes) {
        const next = layoutGuides(
          { ...start, layout: made?.layout ?? start.layout },
          frame,
          { columns, rows, gutter, margin: side, within: box },
        );
        made = next ?? made;
      }
      return made;
    });
  };
  const count = (key: 'columns' | 'rows', name: string) => (
    <NamedLine name={name}>
      <SettledNumber
        label={name}
        mark=""
        value={set[key]}
        min={0}
        max={200}
        onChange={(next) => change({ [key]: Math.round(next) })}
        className="w-24"
      />
    </NamedLine>
  );
  const room = (key: 'gutter' | 'margin', name: string) => (
    <NamedLine name={name}>
      <LengthNumber
        photo={photo}
        frame={frame}
        axis="x"
        label={name}
        mark=""
        value={set[key]}
        min={0}
        max={frame.width}
        onChange={(next) => change({ [key]: next })}
        className="w-24"
      />
    </NamedLine>
  );
  return (
    <section
      aria-label={t('Columns and rows')}
      className="grid grid-cols-1 gap-1.5"
    >
      <h3 className={HEAD}>{t('Columns and rows')}</h3>
      {places.length > 1 ? (
        <div
          role="toolbar"
          aria-label={t('Within')}
          className="flex flex-wrap gap-0.5"
        >
          {places.map((each) => (
            <BarChip
              key={each.within}
              data-within={each.within}
              pressed={within === each.within}
              onClick={() => {
                setAsked(each.within);
                change({}, each.within);
              }}
              className="px-2"
            >
              {each.name}
            </BarChip>
          ))}
        </div>
      ) : null}
      <div className="grid grid-cols-1">
        {count('columns', t('Columns'))}
        {count('rows', t('Rows'))}
        {room('gutter', t('Space between'))}
        {room('margin', t('Margin'))}
      </div>
    </section>
  );
}

/** The box round some. */
function around(
  boxes: readonly { x: number; y: number; width: number; height: number }[],
) {
  if (!boxes.length) return undefined;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

export const guidesScreen: FeatureScreen = {
  id: 'guides',
  Screen: GuidesScreen,
};
