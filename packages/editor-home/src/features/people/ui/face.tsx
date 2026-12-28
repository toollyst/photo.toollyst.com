'use client';

import { cn, useScreenRatio } from '@photo/editor';
import { useEffect, useRef, useState } from 'react';

import { type Face, pictureOfFace } from '../lib/face-pictures';

/** A face as it is in its photo, read once it is on the screen. */
export function FaceView({
  face,
  side,
  className,
}: {
  face: Face;
  /** CSS px. */
  side: number;
  className?: string;
}) {
  const ratio = useScreenRatio();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [isNear, setIsNear] = useState(false);
  const size = Math.round(side * ratio);

  useEffect(() => {
    if (!canvas.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => setIsNear(entry.isIntersecting),
      { rootMargin: '200px' },
    );
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);

  // Which face it is, whatever object says so.
  const { work, face: id } = face;
  const { x, y, width, height } = face.box;
  useEffect(() => {
    if (!isNear) return;
    let isOn = true;
    void pictureOfFace(
      { work, face: id, box: { x, y, width, height } },
      size,
      () => isOn,
    ).then((picture) => {
      const context = canvas.current?.getContext('2d');
      if (isOn && picture && context) {
        context.drawImage(picture, 0, 0, size, size);
      }
    });
    return () => {
      isOn = false;
    };
  }, [work, id, x, y, width, height, size, isNear]);

  return (
    <canvas
      ref={canvas}
      width={size}
      height={size}
      style={{ width: side, height: side }}
      className={cn('block shrink-0 bg-foreground/5', className)}
    />
  );
}
