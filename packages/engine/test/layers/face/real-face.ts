/*
 * A face in the round, as people's faces are: the places the face layer
 * keeps of MediaPipe's canonical face (Apache-2.0, google-ai-edge/mediapipe,
 * canonical_face_model.obj), in mm: right, down and toward the viewer.
 */
const PLACES = [
  0, -83, 45, 19, -82, 43, 35, -80, 37, 51, -75, 27, 63, -66, 14, 71, -54, 1,
  76, -41, -10, 77, -24, -20, 77, -7, -24, 75, 10, -24, 73, 29, -23, 67, 48,
  -17, 59, 62, -6, 51, 72, 7, 41, 80, 19, 32, 85, 28, 23, 90, 36, 13, 93, 41, 0,
  94, 43, -13, 93, 41, -23, 90, 36, -32, 85, 28, -41, 80, 19, -51, 72, 7, -59,
  62, -6, -67, 48, -17, -73, 29, -23, -75, 10, -24, -77, -7, -24, -77, -24, -20,
  -76, -41, -10, -71, -54, 1, -63, -66, 14, -51, -75, 27, -35, -80, 37, -19,
  -82, 43, -44, -27, 32, -43, -26, 33, -40, -25, 34, -37, -24, 36, -32, -23, 38,
  -27, -23, 38, -23, -24, 37, -20, -25, 37, -19, -26, 38, -20, -27, 37, -23,
  -29, 38, -27, -30, 39, -32, -30, 39, -37, -29, 37, -40, -29, 35, -43, -28, 33,
  44, -27, 32, 43, -26, 33, 40, -25, 34, 37, -24, 36, 32, -23, 38, 27, -23, 38,
  23, -24, 37, 20, -25, 37, 19, -26, 38, 20, -27, 37, 23, -29, 38, 27, -30, 39,
  32, -30, 39, 37, -29, 37, 40, -29, 35, 43, -28, 33, -25, 43, 43, -22, 46, 45,
  -18, 48, 48, -13, 51, 52, -7, 53, 54, 0, 54, 55, 7, 53, 54, 13, 51, 52, 18,
  48, 48, 22, 46, 45, 25, 43, 43, 23, 41, 46, 19, 38, 50, 14, 35, 55, 7, 33, 59,
  0, 34, 60, -7, 33, 59, -14, 35, 55, -19, 38, 50, -23, 41, 46, 0, 11, 75, -53,
  -39, 34, -46, -43, 40, -37, -45, 46, -26, -45, 49, -12, -41, 51, -14, -50, 53,
  -28, -51, 50, -40, -51, 45, -50, -48, 38, -57, -43, 28, 53, -39, 34, 46, -43,
  40, 37, -45, 46, 26, -45, 49, 12, -41, 51, 14, -50, 53, 28, -51, 50, 40, -51,
  45, 50, -48, 38, 57, -43, 28, -16, 13, 55, -14, 17, 52, -6, 20, 59, 0, 21, 61,
  6, 20, 59, 14, 17, 52, 16, 13, 55, 0, 11, 75,
];

/**
 * It seen turned aside (to its side), nodding and tilted, in degrees, from
 * about 60 cm: its points in 0–1 of a square image, `size` of it wide.
 */
export function seenFace({
  aside = 0,
  nod = 0,
  tilt = 0,
  size = 0.3,
}: {
  aside?: number;
  nod?: number;
  tilt?: number;
  size?: number;
} = {}): number[] {
  const [a, n, t] = [aside, nod, tilt].map((d) => (d * Math.PI) / 180);
  const points: number[] = [];
  for (let i = 0; i < PLACES.length; i += 3) {
    const [x, y, z] = [PLACES[i], PLACES[i + 1], PLACES[i + 2]];
    const x1 = x * Math.cos(a) + z * Math.sin(a);
    const z1 = z * Math.cos(a) - x * Math.sin(a);
    const y1 = y * Math.cos(n) + z1 * Math.sin(n);
    const z2 = z1 * Math.cos(n) - y * Math.sin(n);
    const near = (size / 150) * (600 / (600 - z2));
    points.push(
      0.5 + (x1 * Math.cos(t) - y1 * Math.sin(t)) * near,
      0.5 + (x1 * Math.sin(t) + y1 * Math.cos(t)) * near,
    );
  }
  return points;
}
