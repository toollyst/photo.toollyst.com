'use client';

import { type ReactNode, useId } from 'react';

/** A part of the form with its name in small letters over it. */
export function Section({
  title,
  help,
  children,
}: {
  title: string;
  help?: ReactNode;
  children: ReactNode;
}) {
  const heading = useId();
  return (
    <section
      aria-labelledby={heading}
      className="grid min-w-0 grid-cols-1 gap-2.5"
    >
      <div className="flex items-center gap-1.5">
        <h3
          id={heading}
          className="font-mono text-2xs tracking-[0.08em] whitespace-nowrap text-faint uppercase"
        >
          {title}
        </h3>
        {help}
      </div>
      {children}
    </section>
  );
}
