import { type RefObject, useEffect, useLayoutEffect, useState } from 'react';

let ruler: CanvasRenderingContext2D | null = null;

/** How wide words are in a font, CSS px. */
function widthOf(words: string, font: string): number {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return 0;
  ruler.font = font;
  return Math.ceil(ruler.measureText(words).width);
}

/** The first of `ways` (longest first) that fits an element's width, by its own font; the last when none does. */
export function useFitting(
  ref: RefObject<HTMLElement | null>,
  ways: readonly string[],
): string {
  const [room, setRoom] = useState<{ width: number; font: string } | null>(
    null,
  );
  const [, setLoads] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const { clientWidth: width } = element;
      const { fontStyle, fontWeight, fontSize, fontFamily } =
        getComputedStyle(element);
      const font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;
      setRoom((now) =>
        now?.width === width && now.font === font ? now : { width, font },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  // The page's fonts come late, and are as wide as they are.
  useEffect(() => {
    const again = () => setLoads((count) => count + 1);
    document.fonts.addEventListener('loadingdone', again);
    return () => document.fonts.removeEventListener('loadingdone', again);
  }, []);
  const last = ways.at(-1) ?? '';
  if (!room) return last;
  return ways.find((way) => widthOf(way, room.font) <= room.width) ?? last;
}
