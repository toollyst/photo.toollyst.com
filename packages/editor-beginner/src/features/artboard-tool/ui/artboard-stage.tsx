'use client';

import {
  copyArtboards,
  editArtboard,
  moveArtboards,
  onArtboards,
  snapSceneOf,
} from '@photo/doc';
import {
  cn,
  layerFrame,
  liveForm,
  type Photo,
  type ToolStageProps,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import {
  type Artboard,
  MAX_ARTBOARDS,
  type Size,
  type SnapScene,
} from '@photo/engine';
import { memo } from 'react';

import { boxStyle } from '../../../shared/lib/stage/boxes';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { BoxStage } from '../../../shared/ui/stage/box-stage';
import {
  boardsOf,
  dropArtboards,
  holdAll,
  nudgeArtboards,
  pickArtboards,
  putDrawn,
  sized,
  useArtboards,
  usePickedArtboards,
} from '../model/artboards';
import { AddBeside } from './add-beside';

/** What pages land on: the others, the canvas, guides and the grid. */
function sceneOf(photo: Photo, but: readonly number[]): SnapScene | null {
  const scene = snapSceneOf(photo, layerFrame(photo));
  const others = boardsOf(photo).filter((_, i) => !but.includes(i));
  // Each a thing too: as far from one as that from the next.
  return scene && { ...scene, artboards: others, objects: others };
}

export function ArtboardStage({ photoId }: ToolStageProps) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Stage photo={photo} /> : null;
}

/** A drag of pages: what is on them goes with them, as the hand takes them. */
function moving(photo: Photo, frame: Size, which: readonly number[]) {
  const { art } = useArtboards.getState();
  // What is on them as the hand takes them: it stays theirs on the way.
  const on = art ? onArtboards(photo, frame) : [];
  let going = { which, layers: which.flatMap((i) => on[i]) };
  const lay = liveForm(photo.id, 'artboards');
  return {
    copy: () => {
      let copies: number[] | null = null;
      usePhotoStore.getState().edit(photo.id, (now) => {
        const made = copyArtboards(now, frame, which, STILL, { art });
        if (!made) return null;
        const { boards, layers } = made.result;
        going = { which: boards, layers };
        copies = boards;
        return made;
      });
      return copies;
    },
    to: (by: typeof STILL) =>
      lay((start) =>
        moveArtboards(start, frame, going.which, by, { art: going.layers }),
      ),
  };
}
const STILL = { x: 0, y: 0 };

/**
 * The pages, in hand: one drawn on the empty part of the canvas, dragged
 * with what is on it, copied with ⌥, sized by its sides and corners, and
 * one more put beside it. The canvas grows to hold them.
 */
function Stage({ photo }: { photo: Photo }) {
  const t = useT();
  const photoId = photo.id;
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const boards = boardsOf(photo);
  const picked = usePickedArtboards(photo);
  const at = picked.length === 1 ? picked[0] : boards.length ? -1 : 0;
  // Without a page the canvas is the first: one more goes beside it.
  const next = boards.length ? boards[at] : { x: 0, y: 0, ...frame };
  return (
    <BoxStage
      photoId={photoId}
      frame={frame}
      handle="artboard"
      boxes={boards.map((box, id) => ({ id, box }))}
      picked={picked}
      onPick={(ids) => pickArtboards(photoId, ids)}
      sceneOf={(but) => sceneOf(photo, but)}
      onMove={(which) => moving(photo, frame, which)}
      onSize={(i) => {
        const lay = liveForm(photoId, 'artboard');
        return (box) =>
          lay(sized(frame, (start) => editArtboard(start, i, box)));
      }}
      onDraw={(box) => putDrawn(photoId, box)}
      onDone={() => holdAll(photoId)}
      onNudge={(by) => nudgeArtboards(photoId, picked, by)}
      onRemove={() => dropArtboards(photoId, picked)}
      words={{
        label: t('Artboards on the photo'),
        about: t(
          'The arrow keys move those picked in the list, ⌫ takes them away.',
        ),
      }}
      draw={({ id, box, picked: on }) => (
        <Page
          board={id === null ? { ...box, name: '' } : boards[id]}
          picked={on}
          frame={frame}
        />
      )}
      beside={
        next && boards.length < MAX_ARTBOARDS ? (
          <div
            className="pointer-events-none absolute"
            style={boxStyle(next, frame)}
          >
            <AddBeside
              photoId={photoId}
              at={at}
              view={JSON.stringify([view, next])}
            />
          </div>
        ) : null
      }
    />
  );
}

/** One page: its edge, its name on it, and its size while it is in hand. */
const Page = memo(function Page({
  board,
  picked,
  frame,
}: {
  board: Artboard;
  picked: boolean;
  frame: Size;
}) {
  return (
    <span
      aria-hidden="true"
      data-artboard={board.name}
      data-picked={picked || undefined}
      style={boxStyle(board, frame)}
      className={cn(
        'pointer-events-none absolute outline-1 outline-foreground/60 outline-solid',
        picked && 'outline-2 outline-brand',
      )}
    >
      <span
        className={cn(
          'stage-upright absolute top-2 left-2 flex max-w-[calc(100%-1rem)] flex-wrap gap-x-1.5 rounded-md bg-glass px-1.5 py-0.5 text-2xs text-foreground ring-1 ring-border',
          picked && 'bg-brand text-brand-foreground ring-0',
        )}
      >
        {board.name ? (
          <span className="min-w-0 [overflow-wrap:anywhere]">{board.name}</span>
        ) : null}
        {picked ? (
          <span className="font-mono whitespace-nowrap tabular-nums">
            {Math.round(board.width)} × {Math.round(board.height)}
          </span>
        ) : null}
      </span>
    </span>
  );
});
