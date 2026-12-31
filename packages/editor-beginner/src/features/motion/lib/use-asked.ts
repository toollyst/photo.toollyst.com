import { useEffect, useState } from 'react';

import { type MotionPart, useMotion } from '../model/motion';

/** Whether a part of the timeline is open: by its button, or asked for by its name. */
export function useAsked(part: MotionPart) {
  const [isOpen, setIsOpen] = useState(false);
  const isAsked = useMotion((s) => s.asked === part);
  useEffect(() => {
    if (!isAsked) return;
    setIsOpen(true);
    useMotion.setState({ asked: null });
  }, [isAsked]);
  return [isOpen, setIsOpen] as const;
}
