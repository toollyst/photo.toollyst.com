'use client';

import type { Mockup, MockupBlend } from '@photo/doc';
import { cn, msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { LAID_SIZE } from '@photo/engine';
import {
  CupSodaIcon,
  type LucideIcon,
  RectangleHorizontalIcon,
  RotateCcwIcon,
  ShirtIcon,
} from 'lucide-react';
import { type ReactNode, useId } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ThingCard } from '../../../shared/ui/thing-card';
import { Says } from '../../../shared/ui/ways';
import {
  type FaceKind,
  type Hand,
  kindOf,
  layBy,
  layByHand,
  mockupOn,
  putMockup,
  setKind,
  takeOff,
  useMockupHand,
} from '../model/mockup';

const KINDS: readonly { kind: FaceKind; name: string; icon: LucideIcon }[] = [
  { kind: 'flat', name: msg('Flat'), icon: RectangleHorizontalIcon },
  { kind: 'round', name: msg('Round'), icon: CupSodaIcon },
  { kind: 'cloth', name: msg('Cloth'), icon: ShirtIcon },
];

const HANDS: readonly { hand: Hand; name: string }[] = [
  { hand: 'art', name: msg('What is laid') },
  { hand: 'face', name: msg('The face') },
];

const BLENDS: readonly { blend: MockupBlend; name: string }[] = [
  { blend: 'multiply', name: msg('Printed dark') },
  { blend: 'screen', name: msg('Printed light') },
];

const useMockup = (photoId: string) => {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return { photo, mockup: photo ? mockupOn(photo) : null };
};

/** Chips side by side, one of them pressed. */
function Choice({ name, children }: { name: string; children: ReactNode }) {
  return (
    <fieldset aria-label={name} className="m-0 flex min-w-0 gap-1 border-0 p-0">
      {children}
    </fieldset>
  );
}

function Kinds({
  photoId,
  mockup,
  className,
}: {
  photoId: string;
  mockup: Mockup;
  className?: string;
}) {
  const t = useT();
  const now = kindOf(mockup);
  return KINDS.map(({ kind, name, icon: Icon }) => (
    <BarChip
      key={kind}
      data-mockup-kind={kind}
      pressed={kind === now}
      onClick={() => setKind(photoId, mockup, kind)}
      className={cn('min-w-0 px-1.5', className)}
    >
      <Icon className="size-4" />
      {t(name, undefined, 'face')}
    </BarChip>
  ));
}

/** Nothing laid yet: what to press, and the ways without a press. */
function Ways({ photo }: { photo: Photo }) {
  const t = useT();
  return (
    <div className="flex flex-wrap gap-1">
      {photo.area ? (
        <BarChip
          data-mockup-selected
          onClick={() => void layBy(photo.id, { selected: true })}
          className="bg-accent"
        >
          {t('Lay it on what is selected')}
        </BarChip>
      ) : null}
      <BarChip
        data-mockup-by-hand
        onClick={() => layByHand(photo.id)}
        className="bg-accent"
      >
        {t('Place the corners by hand')}
      </BarChip>
    </div>
  );
}

const Card = ({ photoId }: { photoId: string }) => {
  const t = useT();
  return (
    <ThingCard
      photoId={photoId}
      things={['object']}
      without={{
        name: t('Place the corners by hand'),
        onPress: () => layByHand(photoId),
      }}
    />
  );
};

/** What it is laid on, and how it lies there. */
export function MockupOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const { photo, mockup } = useMockup(photoId);
  const { hand } = useMockupHand();
  const [size, turn, folds] = [useId(), useId(), useId()];
  if (!photo) return null;
  if (!mockup) {
    return (
      <div className="grid grid-cols-1 gap-3">
        <Says>
          {t(
            'Press the thing to lay it on: a cup, a box, a sign, a screen, a shirt.',
          )}
        </Says>
        <Card photoId={photoId} />
        <Ways photo={photo} />
      </div>
    );
  }
  const { laid, id } = mockup;
  return (
    <div className="grid grid-cols-1 gap-3">
      <Card photoId={photoId} />
      <Choice name={t('What it is laid on')}>
        <Kinds photoId={photoId} mockup={mockup} className="flex-1" />
      </Choice>
      <Choice name={t('What a hand moves')}>
        {HANDS.map((each) => (
          <BarChip
            key={each.hand}
            data-mockup-hand={each.hand}
            pressed={each.hand === hand}
            onClick={() => useMockupHand.setState({ hand: each.hand })}
            className="min-w-0 flex-1 px-1.5"
          >
            {t(each.name)}
          </BarChip>
        ))}
      </Choice>
      <Says>
        {hand === 'face'
          ? t('Drag the points onto the corners of the thing.')
          : t('Drag it over the face. Press another thing to lay it there.')}
      </Says>
      <div className="grid grid-cols-1">
        <ValueLine
          id={size}
          name={t('Size')}
          value={Math.round(laid.size * 100)}
          unit="%"
          least={LAID_SIZE.least * 100}
          most={LAID_SIZE.most * 100}
          toSlider={(value) => Math.sqrt(Math.min(1, value / 200))}
          fromSlider={(at) => Math.max(1, Math.round(at * at * 200))}
          onChange={(next) =>
            putMockup(photoId, id, { size: next / 100 }, true)
          }
        />
        <ValueLine
          id={turn}
          name={t('Turned')}
          value={Math.round(laid.turn)}
          unit="°"
          least={-180}
          most={180}
          both
          toSlider={(value) => value / 180}
          fromSlider={(at) => Math.round(at * 180)}
          onChange={(next) => putMockup(photoId, id, { turn: next }, true)}
        />
        {mockup.folds ? (
          <ValueLine
            id={folds}
            name={t('Follows folds')}
            value={Number(mockup.folds.values.horizontal) || 0}
            least={0}
            most={100}
            toSlider={(value) => value / 100}
            fromSlider={(at) => Math.round(at * 100)}
            onChange={(next) =>
              putMockup(photoId, id, { strength: next }, true)
            }
          />
        ) : null}
      </div>
      <Choice name={t('How it is printed')}>
        {BLENDS.map(({ blend, name }) => (
          <BarChip
            key={blend}
            data-mockup-blend={blend}
            pressed={mockup.outer.values.blend === blend}
            onClick={() => putMockup(photoId, id, { blend })}
            className="min-w-0 flex-1 px-1.5"
          >
            {t(name)}
          </BarChip>
        ))}
      </Choice>
      <BarChip
        data-mockup-off
        onClick={() => takeOff(photoId, id)}
        className="justify-self-start"
      >
        <RotateCcwIcon />
        {t('Take it off')}
      </BarChip>
    </div>
  );
}

/** A phone's row: the kinds of face, or the ways to lay it. */
export function MockupRow({ photoId }: { photoId: string }) {
  const { photo, mockup } = useMockup(photoId);
  if (!photo) return null;
  return mockup ? (
    <Kinds photoId={photoId} mockup={mockup} className="shrink-0 px-2.5" />
  ) : (
    <Ways photo={photo} />
  );
}
