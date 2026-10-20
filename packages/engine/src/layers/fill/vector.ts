import type { VectorLayer } from '../vector';

/** A color fill as vectors: the whole image, in its color. */
export const fillVector: VectorLayer = {
  // One opaque color everywhere.
  covers: () => true,
  draw(props, image) {
    const { width, height } = image;
    return {
      place: null,
      marks: [
        {
          trace: (to) => {
            to.moveTo(0, 0);
            to.lineTo(width, 0);
            to.lineTo(width, height);
            to.lineTo(0, height);
            to.closePath();
          },
          fill: { type: 'color', color: String(props.color) },
        },
      ],
    };
  },
};
