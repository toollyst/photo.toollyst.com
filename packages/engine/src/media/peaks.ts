import type { Stereo } from './pcm';

/** How many peaks a second of sound is drawn by. */
export const PEAKS = 200;

/** Gathers the loudest of every bit of a sound, handed over a stretch at a time from its start. */
export class PeakMeter {
  /** Each 0–255. */
  readonly peaks: Uint8Array<ArrayBuffer>;
  private at = 0;

  constructor(
    private readonly rate: number,
    seconds: number,
  ) {
    this.peaks = new Uint8Array(Math.ceil(seconds * PEAKS));
  }

  add([left, right]: Stereo) {
    const { peaks, rate } = this;
    for (let i = 0; i < left.length; i++) {
      const k = Math.floor(((this.at + i) * PEAKS) / rate);
      if (k >= peaks.length) break;
      const loud = Math.max(Math.abs(left[i]), Math.abs(right[i]));
      const level = Math.min(255, Math.round(loud * 255));
      if (level > peaks[k]) peaks[k] = level;
    }
    this.at += left.length;
  }

  /** How many of the peaks are done. */
  get done(): number {
    return Math.min(
      this.peaks.length,
      Math.floor((this.at * PEAKS) / this.rate),
    );
  }
}
