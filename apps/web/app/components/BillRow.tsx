// One receipt on the home list (docs/specs/components.md, "BillRow"). Not a
// link and no controls: the list wraps it in a button, which is why everything
// here is a span.
export type BillRowProps = {
  name: string;
  untitled: boolean;
  total: string;
  date: string;
  status: string;
  // Whose move it is; colours the status. The status text says it too.
  state: "your-move" | "waiting" | "done";
  // A draft's finished steps out of five, or null once finalized. It is also
  // the position of the step in hand: the segment after the finished ones.
  stepsDone: number | null;
};

const STATE_INK: Record<BillRowProps["state"], string> = {
  "your-move": "text-brand",
  waiting: "text-warning",
  done: "text-ink-muted",
};
const STATE_DOT: Record<BillRowProps["state"], string> = {
  "your-move": "bg-brand",
  waiting: "bg-warning",
  done: "bg-ink-muted",
};

// A draft's step bar, by where each segment sits against the step in hand:
// done, in hand, or not started. The one in hand breathes, slowly, so a draft
// reads as moving rather than stalled; still ink says the same thing when
// motion is turned down.
const SEGMENT = [
  "bg-brand",
  "bg-brand animate-pulse [animation-duration:2.3s] motion-reduce:animate-none motion-reduce:bg-brand/30",
  "bg-line",
];

export function BillRow({ name, untitled, total, date, status, state, stepsDone }: BillRowProps) {
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex items-baseline justify-between gap-3">
        <span className={untitled ? "truncate font-medium text-ink-muted" : "truncate font-semibold text-ink"}>
          {name}
        </span>
        <span className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{total}</span>
      </span>
      <span className="flex min-w-0 items-center gap-2 text-sm">
        <span aria-hidden className={`size-2 shrink-0 rounded-full ${STATE_DOT[state]}`} />
        <span className={`truncate font-medium ${STATE_INK[state]}`}>{status}</span>
        <span className="shrink-0 text-ink-muted">· {date}</span>
      </span>
      {stepsDone !== null && (
        <span aria-hidden className="flex gap-1 pt-1">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={`h-1 flex-1 rounded-full ${SEGMENT[Math.sign(i - stepsDone) + 1]}`} />
          ))}
        </span>
      )}
    </span>
  );
}
