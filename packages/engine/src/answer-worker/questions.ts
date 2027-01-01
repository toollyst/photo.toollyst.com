import type { AreaMeasure, AreaPartMeasure } from '../core/graph/measure';
import type { Gathered } from '../filters/gather';
import type { ScannedPhoto } from '../filters/scan-photos';
import type { BlemishFace, FaceBlemish } from '../layers/face/blemishes';
import type { EyesLaid, PartOf } from '../layers/face/open-eyes';
import type { LivePaintDrawing } from '../layers/live-paint/graph';
import type { DustSpeck } from '../retouch/dust';
import type { Pixels } from '../retouch/pixels';
import type { PackedGraph } from './packed';

/*
 * What the answer worker is asked: one question of up to some seconds, on a
 * thread of its own, apart from the window and from the render worker. The
 * window starts it for the question and ends it with the answer, or once no
 * one wants it (`render/ask-apart.ts`). Pixels and pictures are handed over
 * both ways. Another question is a line here and one in `worker.ts`.
 */

/** A selection as straight RGBA (its alpha is what counts), and the picture under it. */
export type MeasureRequest = {
  width: number;
  height: number;
  mask: Uint8ClampedArray;
  picture: ImageBitmap | null;
  /** Whether each place it is in on its own is wanted too, none under so many pixels. */
  parts: { least: number } | null;
};

export type AreaMeasured = {
  /** All of it; null when nothing is selected. */
  whole: AreaMeasure | null;
  parts: AreaPartMeasure[];
};

/** Where open eyes go, the pixels there, and those they come from. */
export type EyesRequest = { laid: EyesLaid; own: PartOf; theirs: PartOf };

/** The eyes' pixels where they go, and how far from it the edge is, in levels. */
export type EyesMade = { pixels: Pixels; edge: number };

export type Questions = {
  /** How far a picture leans, by its clearest lines (`leanOf`). */
  lean: { asked: ImageBitmap; answer: number | null };
  /** What stands its uprights up and lays level what lies level, by how its edges gather (`gather`). */
  gathered: { asked: ImageBitmap; answer: Gathered };
  /** The photos laid on a scanner's glass (`photosOnScan`). */
  scanned: { asked: ImageBitmap; answer: ScannedPhoto[] };
  /** A RAW's camera data (`packRawPixels`) made small, its long side at most `side` (`packSmallRaw`). */
  smallRaw: { asked: { linear: Blob; side: number }; answer: Blob };
  /** A small one as camera data again, as large as its RAW (`unpackSmallRaw`). */
  largeRaw: { asked: Blob; answer: Blob };
  /** A selection's numbers, by each pixel of it. */
  measure: { asked: MeasureRequest; answer: AreaMeasured };
  /** The faces and edges the lines of a drawing close off (`livePaintGraph`). */
  faces: { asked: LivePaintDrawing; answer: PackedGraph };
  /** The marks on the skin of faces, half a second a face. */
  blemishes: { asked: readonly BlemishFace[]; answer: FaceBlemish[] };
  /** The dust of the sensor in a picture, however faint (`findDust`). */
  dust: { asked: Pixels; answer: DustSpeck[] };
  /** The open eyes of one picture made ready for a face of another. */
  eyes: { asked: EyesRequest; answer: EyesMade };
};

export type Question = keyof Questions;

export type AnswerRequest<Q extends Question = Question> = {
  question: Q;
  asked: Questions[Q]['asked'];
};

export type AnswerMessage = { answer: unknown } | { error: string };
