import type { Box } from '../core/pixels/spill-plane';
import type { LinedUpBy } from '../stack/align';
import type { Gray } from '../stack/features';
import type { Fusion, FusionShot, StripPlan } from '../stack/fusion';
import type { GhostAmount, SmallShot } from '../stack/ghosts';
import type { JudgedShot } from '../stack/kind';
import type { StackMode } from '../stack/merge';
import type {
  PanoramaLayout,
  PanoramaPlan,
  PartSeams,
  Pixels,
  ShotPart,
  StitchSeams,
} from '../stack/panorama';

/*
 * What the render worker asks the merge workers over their ports, and what
 * each answers: pure pieces of a merge (`stack/`), so that no other photo
 * waits for one and several cores share it. `job` names a merge that more
 * than one question is about; `done` ends it.
 */

export type MergeWork =
  /** What shots were taken for. Answers a ShotsRead. */
  | { type: 'judge'; shots: JudgedShot[] }
  /** Shots lined up on one of them. Answers their warps. */
  | {
      type: 'line-up';
      grays: Float32Array[];
      reference: number;
      width: number;
      height: number;
      by: LinedUpBy;
    }
  /** What moved between a bracket's shots. Answers a map for each. */
  | {
      type: 'ghosts';
      shots: SmallShot[];
      reference: number;
      width: number;
      height: number;
      amount: GhostAmount;
    }
  /** Rows of every shot made one by a stack mode. Answers the rows' bytes. */
  | { type: 'rows'; shots: Uint8ClampedArray[]; mode: StackMode }
  /** Where a panorama's shots stand. Answers a PanoramaPlan. */
  | { type: 'plan'; grays: Gray[]; layout: PanoramaLayout }
  /** Its seams. Answers StitchSeams. */
  | {
      type: 'seams';
      plan: PanoramaPlan;
      scale: number;
      reach: Float32Array[];
      colors: Float32Array[];
      blend: boolean;
      crop: boolean;
    }
  /** What placed shot `k` shows on the grid the seams are worked out on. Answers its reach and colors (`gridOf`). */
  | {
      type: 'grid';
      job: number;
      /** Given with the first a worker is asked of this job. */
      plan?: PanoramaPlan;
      scale: number;
      k: number;
      photo: Pixels;
    }
  /** A part of it, from the parts of the shots it reads. Answers a StitchedPart. */
  | {
      type: 'stitch';
      job: number;
      /** Given with the first part a worker makes of it. */
      plan?: PanoramaPlan;
      scale: number;
      shots: ShotPart[];
      seams: PartSeams;
      part: Box;
    }
  /** Its edges stretched to the frame, then filled or cropped. Answers Pixels. */
  | {
      type: 'edges';
      picture: Pixels;
      warp: number;
      after: 'fill' | 'crop' | null;
    }
  /** A strip of a fusion: begun; then every shot's rows weighed, and every one's added; then made. */
  | { type: 'strip'; job: number; fusion: Fusion; plan: StripPlan }
  | { type: 'weigh'; job: number; shot: FusionShot }
  /** Answers what is broad of the shot (`FusionStrip.add`). */
  | { type: 'add'; job: number; shot: FusionShot }
  /** Answers the strip's rows as opaque RGBA bytes. */
  | { type: 'made'; job: number; broad: Float32Array }
  | { type: 'done'; job: number };

export type StitchedPart = {
  data: Uint8ClampedArray;
  /** The parts of the shots it needed past those given; null: it is whole. */
  more: (Box | null)[] | null;
};

export type MergePortRequest = MergeWork & { id: number };

/** What the window sends a merge worker. */
export type MergeWorkerRequest = { type: 'port'; port: MessagePort };

export type { StitchSeams };
