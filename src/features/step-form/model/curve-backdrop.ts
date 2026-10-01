import { createContext, type ReactNode } from 'react';

/**
 * What the curve editor draws behind its curve, as in Lightroom: the levels
 * of the picture going into the step. Given by whoever knows the picture
 * (the Properties window); empty elsewhere, e.g. in Quick.
 */
export const CurveBackdrop = createContext<ReactNode>(null);
