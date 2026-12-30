import type { ReactNode } from 'react';

/** A number with its name before it, in one line. The field says its own name to assistive tech. */
export const NamedLine = ({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) => (
  <div className="flex min-h-8 items-center justify-between gap-2">
    <span
      aria-hidden="true"
      className="text-(length:--text-ui) whitespace-nowrap"
    >
      {name}
    </span>
    {children}
  </div>
);
