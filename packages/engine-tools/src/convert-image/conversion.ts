import { type AnyTool, defineTool } from '@photo/engine';
import { ArrowRightLeftIcon } from 'lucide-react';

type Conversion = {
  slug: string;
  name: string;
  description: string;
  keywords: string[];
  to: 'image/jpeg' | 'image/png' | 'image/webp';
};

/** A one-way conversion with its own page, e.g. PNG to JPG. Unlisted: Convert Image covers it in the workspace. */
export function formatConversion(conversion: Conversion): AnyTool {
  const lossy = conversion.to !== 'image/png';
  return defineTool({
    id: conversion.slug,
    slug: conversion.slug,
    name: conversion.name,
    description: conversion.description,
    category: 'convert',
    icon: ArrowRightLeftIcon,
    keywords: conversion.keywords,
    listed: false,
    layers: [
      {
        id: 'out',
        kind: 'encode',
        props: { format: conversion.to, quality: lossy ? 90 : 100 },
      },
    ],
    fields: lossy
      ? { quality: { bind: 'out.quality' }, matte: { bind: 'out.matte' } }
      : {},
    summarize: (values, t) =>
      lossy ? `${t(conversion.name)} · ${values.quality}%` : t(conversion.name),
  });
}
