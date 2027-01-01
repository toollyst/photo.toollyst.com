import type { Eyes } from '../../../shared/model/stage/seen-as';

/*
 * What eyes without one kind of cones see of a color: Machado, Oliveira and
 * Fernandes, "A Physiologically-based Model for Simulation of Color Vision
 * Deficiency" (2009), at its most severe, in linear RGB. Without blue cones
 * it is an estimate, as they say themselves.
 */
export const EYES: Readonly<Record<Eyes, readonly [number, number, number][]>> =
  {
    protan: [
      [0.152286, 1.052583, -0.204868],
      [0.114503, 0.786281, 0.099216],
      [-0.003882, -0.048116, 1.051998],
    ],
    deutan: [
      [0.367322, 0.860646, -0.227968],
      [0.280085, 0.672501, 0.047413],
      [-0.01182, 0.04294, 0.968881],
    ],
    tritan: [
      [1.255528, -0.076749, -0.178779],
      [-0.078411, 0.930809, 0.147602],
      [0.004733, 0.691367, 0.3039],
    ],
  };

/** As an SVG filter's matrix takes them, clearness left as it is. */
export const matrixOf = (eyes: Eyes): string =>
  [...EYES[eyes].map((row) => [...row, 0, 0]), [0, 0, 0, 1, 0]]
    .flat()
    .join(' ');
