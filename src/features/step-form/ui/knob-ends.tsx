/** What the two ends of a Quick slider do, e.g. "Cooler" and "Warmer". */
export function KnobEnds({ ends }: { ends: readonly [string, string] }) {
  return (
    <span
      aria-hidden="true"
      className="-mt-0.5 flex justify-between gap-3 text-[11px] whitespace-nowrap text-muted-foreground"
    >
      <span>{ends[0]}</span>
      <span>{ends[1]}</span>
    </span>
  );
}
