import { describe, expect, it } from 'vitest';
import {
  DEVICE_FACES,
  deviceFace,
  facePrint,
  isDeviceFont,
  samePrint,
} from '../../src/layers/text/device-faces';
import { TEXT_FONTS } from '../../src/layers/text/spec';

/** A face measured as a fixed-width font `advance` wide, `ink` of it inked. */
const measurer =
  (advance: number, ink = advance) =>
  (text: string) => ({
    width: text.length * advance,
    actualBoundingBoxLeft: 0,
    actualBoundingBoxRight: text.length * ink,
    actualBoundingBoxAscent: 70,
    actualBoundingBoxDescent: 20,
  });

describe('device fonts as installed faces', () => {
  it('knows the faces of every device stack offered', () => {
    const stacks = TEXT_FONTS.filter((font) => !font.value.includes(':')).map(
      (font) => font.value,
    );
    expect(stacks.sort()).toEqual(Object.keys(DEVICE_FACES).sort());
    expect(stacks.every(isDeviceFont)).toBe(true);
    expect(isDeviceFont('g:Inter')).toBe(false);
    expect(isDeviceFont('toString')).toBe(false);
  });

  it('takes a face only when it measures as the stack draws', () => {
    const drawn = facePrint(measurer(60));
    expect(samePrint(drawn, facePrint(measurer(60)))).toBe(true);
    // Another face, or the same one made bolder by the browser.
    expect(samePrint(drawn, facePrint(measurer(61)))).toBe(false);
    expect(samePrint(drawn, facePrint(measurer(60, 61)))).toBe(false);
  });

  it('has no face where the device doesn’t tell its fonts', async () => {
    expect(await deviceFace('serif', 400)).toBeNull();
    expect(await deviceFace('g:Inter', 400)).toBeNull();
  });
});
