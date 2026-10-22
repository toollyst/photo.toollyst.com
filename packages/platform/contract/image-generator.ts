import { describe, expect, it } from 'vitest';

import type { GenerateRequest, GeneratorModel, ImageGenerator } from '../src';

/** A generator, the model it runs, and a picture (PNG) to fill in. */
export type ImageGeneratorUnderTest = {
  generator: ImageGenerator;
  model: GeneratorModel;
  picture: { png: Uint8Array; width: number; height: number };
};

const PNG = [0x89, 0x50, 0x4e, 0x47];

/**
 * A model on the device: none until downloaded (progress up to its size),
 * then pictures made by it, as many as asked, until it is removed.
 */
export function imageGeneratorContract(
  name: string,
  make: () => ImageGeneratorUnderTest,
) {
  describe(`${name}: ImageGenerator`, () => {
    const request = ({ model, picture }: ImageGeneratorUnderTest) =>
      ({
        model,
        prompt: 'a red apple',
        width: picture.width,
        height: picture.height,
        image: picture.png,
        seed: 1,
        count: 2,
      }) satisfies GenerateRequest;

    it('downloads the model, its progress up to its size', async () => {
      const under = make();
      const { generator, model } = under;
      expect(await generator.isKept(model)).toBe(false);
      await expect(generator.generate(request(under))).rejects.toThrow();
      const total = model.files.reduce((sum, file) => sum + file.bytes, 0);
      let last = 0;
      await generator.download(model, (received, of) => {
        expect(of).toBe(total);
        expect(received).toBeGreaterThanOrEqual(last);
        last = received;
      });
      expect(last).toBe(total);
      expect(await generator.isKept(model)).toBe(true);
    });

    it('makes the variations asked for, then nothing once removed', async () => {
      const under = make();
      const { generator, model } = under;
      await generator.download(model, () => undefined);
      const made = await generator.generate(request(under));
      expect(made).toHaveLength(2);
      for (const png of made) expect([...png.slice(0, 4)]).toEqual(PNG);
      await generator.remove(model);
      expect(await generator.isKept(model)).toBe(false);
      await expect(generator.generate(request(under))).rejects.toThrow();
    });

    it('stops downloading when told', async () => {
      const under = make();
      const stop = new AbortController();
      stop.abort();
      await expect(
        under.generator.download(under.model, () => undefined, stop.signal),
      ).rejects.toThrow();
      expect(await under.generator.isKept(under.model)).toBe(false);
    });
  });
}
