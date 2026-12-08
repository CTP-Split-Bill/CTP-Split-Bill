"use client";

// How-it-works steps on the signed-out landing: one card that slides across a
// wide screen, or a stack a phone's scroll pins and tears through, card by card.
// Spec: docs/specs/bills/list-screen.md, "Landing steps".
import { useEffect, useRef, useState } from "react";

const STEPS = [
  { title: "Scan Your Receipt", detail: "Using AI-powered receipt scanner", fill: "bg-person-1" },
  { title: "Invite Your Friends", detail: "Split with as many people as you want", fill: "bg-person-2" },
  { title: "Choose Your Items", detail: "Each person grabs what they ordered", fill: "bg-person-3" },
  { title: "Get Your Bill", detail: "Receive a personalized list with what you owe", fill: "bg-person-4" },
];

const CARD =
  "flex w-full flex-col items-center justify-center gap-4 rounded-card border border-line bg-surface p-6 text-center shadow-sm";
const TAPPABLE =
  "cursor-pointer outline-none hover:border-brand focus-visible:ring-[3px] focus-visible:ring-brand/50";

const nextIndex = (index: number) => (index + 1) % STEPS.length;

const announce = (step: number) =>
  `Step ${step + 1} of ${STEPS.length}: ${STEPS[step].title}. ${STEPS[step].detail}`;

/* ---------------------------------------------------------------- wide screen */

// Buttons allow only phrasing content, so everything here is a span.
function StepContent({ index }: { index: number }) {
  return (
    <>
      <span className={`flex size-14 items-center justify-center rounded-full font-heading text-2xl font-semibold text-person-ink ${STEPS[index].fill}`}>
        <span className="sr-only">Step </span>
        {index + 1}
      </span>
      <span className="font-heading text-2xl font-semibold text-balance">{STEPS[index].title}</span>
      <span className="text-lg text-balance text-ink-muted">{STEPS[index].detail}</span>
      <span className="text-sm font-medium text-brand">
        {nextIndex(index) === 0 ? "Start over" : "Next step"}
      </span>
    </>
  );
}

function SlidingCard() {
  const [step, setStep] = useState(0);
  return (
    // Wider than the page's column: the card travels across the screen.
    <div className="relative left-1/2 w-[calc(100vw-4rem)] max-w-6xl -translate-x-1/2">
      {/* A third of the track, so two thirds of travel over the three moves. */}
      <div
        className="w-1/3 transition-transform duration-500 ease-in-out motion-reduce:transition-none"
        style={{ transform: `translateX(${(step * 200) / (STEPS.length - 1)}%)` }}
      >
        <button type="button" onClick={() => setStep(nextIndex(step))} className={`${CARD} ${TAPPABLE} min-h-80`}>
          {/* Keyed so each step's text fades in. */}
          <span
            key={step}
            className="flex flex-col items-center gap-4 transition-opacity duration-500 motion-reduce:transition-none starting:opacity-0"
          >
            <StepContent index={step} />
          </span>
        </button>
      </div>
      {/* Padding puts the first and last dot under the card's centre there. */}
      <div className="relative mt-4 px-[calc(100%/6)]">
        <div className="absolute inset-x-[calc(100%/6)] top-1/2 h-0.5 bg-line" />
        <ol className="relative -mx-5.5 flex justify-between">
          {STEPS.map(({ title, fill }, index) => (
            <li key={title}>
              <button
                type="button"
                aria-label={`Step ${index + 1}: ${title}`}
                aria-current={index === step ? "step" : undefined}
                onClick={() => setStep(index)}
                className="flex size-11 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-brand/50"
              >
                <span className={`rounded-full ${fill} ${index === step ? "size-6 border-2 border-ink" : "size-4"}`} />
              </button>
            </li>
          ))}
        </ol>
      </div>
      <p role="status" className="sr-only">
        {announce(step)}
      </p>
    </div>
  );
}

/* --------------------------------------------------------------------- phone */

// One viewport of scrolling per step, and one more so the last card is read
// before the pin lets the page go.
const TRACK = `${(STEPS.length + 1) * 100}svh`;

// Every card is the same box, so a tear's pieces land exactly over the next one.
const FACE = "h-[64svh]";

// A soft-edged mask three cards wide, slid from off the left to home, so the
// instruction arrives left to right. The delay lets a tear finish exposing the
// card before its words are written in.
const WRITE_IN =
  "[mask-image:linear-gradient(to_right,#000_0%,#000_45%,transparent_55%)] [mask-size:300%_100%] [mask-repeat:no-repeat] [mask-position:0_0] transition-[mask-position] delay-200 duration-700 ease-out starting:[mask-position:-200%_0] motion-reduce:transition-none";

type Point = [number, number];

// A card tears in one cut or two, each along its middle: down its centre,
// across its middle, or one and then the other. Each card tears its own way,
// and the last card is never left behind, so it never tears.
const DOWN = 0;
const ACROSS = 1;
const MIDDLE = 50;
const CUTS = [[DOWN], [ACROSS], [DOWN, ACROSS]];

// A cut is sampled every eighth of the way along it. Both sides of a cut read
// the same ragged profile, so the pieces still tile the card exactly, and the
// sample at the middle is flat, so two cuts meet where they cross.
const ALONG = [0, 12.5, 25, 37.5, 50, 62.5, 75, 87.5, 100];
const RAGGED = [1.3, -1.1, 0.9, -1.5, 1.2, -0.8, 1.6, -1.2, 1];

const wobble = (cut: number, at: number) =>
  ALONG[at] === MIDDLE ? 0 : RAGGED[(at + 2 * cut) % RAGGED.length];

// The points of one cut between two of its samples, in that order.
function cutPoints(cut: number, down: boolean, from: number, to: number): Point[] {
  const first = ALONG.indexOf(from);
  const last = ALONG.indexOf(to);
  const way = first < last ? 1 : -1;
  const points: Point[] = [];
  for (let at = first; at !== last + way; at += way) {
    const off = MIDDLE + wobble(cut, at);
    points.push(down ? [off, ALONG[at]] : [ALONG[at], off]);
  }
  return points;
}

// One piece of a torn card: which side of each cut it lies on, with no side for
// a cut that card does not make. It is clipped out of a whole copy of the card,
// so the card's own edges stay straight and only a cut edge is ragged.
type Piece = { half: number | null; row: number | null; clip: string };

function shapePiece(half: number | null, row: number | null): Piece {
  const x0 = half === null ? 0 : MIDDLE * half;
  const x1 = half === null ? 100 : x0 + MIDDLE;
  const y0 = row === null ? 0 : MIDDLE * row;
  const y1 = row === null ? 100 : y0 + MIDDLE;
  const top: Point[] = y0 === 0 ? [[x0, 0], [x1, 0]] : cutPoints(ACROSS, false, x0, x1);
  const right: Point[] = x1 === 100 ? [[100, y0], [100, y1]] : cutPoints(DOWN, true, y0, y1);
  const bottom: Point[] = y1 === 100 ? [[x1, 100], [x0, 100]] : cutPoints(ACROSS, false, x1, x0);
  const left: Point[] = x0 === 0 ? [[0, y1], [0, y0]] : cutPoints(DOWN, true, y1, y0);
  const edge = [...top, ...right, ...bottom, ...left];
  return { half, row, clip: `polygon(${edge.map(([x, y]) => `${x}% ${y}%`).join(", ")})` };
}

// Two pieces for one cut, four for two.
const PIECES = CUTS.map((cuts) =>
  (cuts.includes(DOWN) ? [0, 1] : [null]).flatMap((half) =>
    (cuts.includes(ACROSS) ? [0, 1] : [null]).map((row) => shapePiece(half, row)),
  ),
);

// A cut parts the pieces it separates, and only once the cut before it has
// landed; the pieces then spread and fade away.
function tearFrames(cuts: number[], piece: Piece): Keyframe[] {
  const easing = "cubic-bezier(0.3, 0, 0.5, 1)";
  const side = (cut: number) => {
    const at = cut === DOWN ? piece.half : piece.row;
    return at === null ? 0 : at ? 1 : -1;
  };
  let x = 0;
  let y = 0;
  let turn = 0;
  const frames: Keyframe[] = [
    { offset: 0, transform: "translate(0%, 0%) rotate(0deg)", opacity: 1, easing },
  ];
  cuts.forEach((cut, at) => {
    const part = side(cut) * (at === 0 ? 3 : 2.5);
    if (cut === DOWN) {
      x += part;
      turn += part * 0.25;
    } else {
      y += part;
    }
    frames.push({
      // The cuts are all landed by the time the pieces start to fall.
      offset: (0.62 * (at + 1)) / cuts.length,
      transform: `translate(${x}%, ${y}%) rotate(${turn}deg)`,
      opacity: 1,
      easing: at + 1 === cuts.length ? "ease-in" : easing,
    });
  });
  // Away from the centre of the card it came from, turning as it goes.
  frames.push({
    offset: 1,
    transform: `translate(${x + side(DOWN) * 12}%, ${y + side(ACROSS) * 26}%) rotate(${turn + (side(DOWN) || side(ACROSS)) * 4}deg)`,
    opacity: 0,
  });
  return frames;
}

function PhoneFace({ index, written }: { index: number; written: boolean }) {
  const { title, detail, fill } = STEPS[index];
  return (
    <>
      <span className={`flex size-16 items-center justify-center rounded-full font-heading text-3xl font-semibold text-person-ink ${fill}`}>
        <span className="sr-only">Step </span>
        {index + 1}
      </span>
      {/* Keyed so the instruction is written in each time the card is reached. */}
      <span key={written ? "written" : "plain"} className={`flex flex-col items-center gap-3 ${written ? WRITE_IN : ""}`}>
        <span className="font-heading text-2xl font-semibold text-balance">{title}</span>
        <span className="text-lg text-balance text-ink-muted">{detail}</span>
      </span>
      {index < STEPS.length - 1 ? <span className="text-sm font-medium text-brand">Next step</span> : null}
    </>
  );
}

// The card just left behind: a clipped copy of it per piece, parted by its own
// cuts, over the card that follows. Decorative — the live card carries the step.
function TornCard({ index }: { index: number }) {
  const pieces = useRef<(HTMLDivElement | null)[]>([]);
  const cuts = CUTS[index];
  const shapes = PIECES[index];
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    pieces.current.forEach((piece, at) => {
      if (!piece) return;
      // Reduced motion: the card is gone the moment it is left, pieces unmoved.
      if (still) piece.style.opacity = "0";
      else piece.animate(tearFrames(cuts, shapes[at]), { duration: 700 + 200 * cuts.length, fill: "forwards" });
    });
  }, [cuts, shapes]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      {shapes.map((piece, at) => (
        <div
          key={at}
          ref={(node) => { pieces.current[at] = node; }}
          style={{ clipPath: piece.clip }}
          className={`${CARD} absolute inset-0 h-full`}
        >
          <PhoneFace index={index} written={false} />
        </div>
      ))}
    </div>
  );
}

function PhoneStack() {
  const track = useRef<HTMLDivElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const follow = useRef(false);
  const [step, setStep] = useState(0);
  const [entered, setEntered] = useState(false);

  // Scroll position is the only state: one viewport of it per step. A tap
  // scrolls to the next step rather than setting it, so the two never disagree.
  useEffect(() => {
    let queued = false;
    function read() {
      queued = false;
      const box = track.current?.getBoundingClientRect();
      const pinned = panel.current?.offsetHeight ?? 0;
      if (!box || !pinned) return;
      const travel = box.height - pinned;
      const through = travel > 0 ? (-box.top / travel) * STEPS.length : 0;
      setStep(Math.max(0, Math.min(STEPS.length - 1, Math.floor(through))));
      // The takeover is under way: the first card can expand into it.
      if (box.top < pinned * 0.75) setEntered(true);
    }
    function onScroll() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(read);
    }
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  // A tap or Enter moves the page, so focus follows the card it lands on.
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    cards.current[step]?.focus({ preventScroll: true });
  }, [step]);

  function goTo(index: number) {
    const box = track.current?.getBoundingClientRect();
    const pinned = panel.current?.offsetHeight ?? 0;
    if (!box || !pinned) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    follow.current = true;
    window.scrollTo({
      // A pixel into the step's own stretch of the track, so rounding can't
      // land short of it and leave the card before it on screen.
      top: window.scrollY + box.top + ((box.height - pinned) * index) / STEPS.length + 1,
      behavior: still ? "auto" : "smooth",
    });
  }

  return (
    <section aria-labelledby="how-it-works-phone" className="md:hidden">
      {/* Wider and taller than the page's column: the steps own the screen for
          as long as the track scrolls. */}
      <div ref={track} style={{ height: TRACK }} className="relative left-1/2 w-screen -translate-x-1/2">
        <div ref={panel} className="sticky top-0 flex h-svh flex-col items-center justify-center gap-8 overflow-hidden bg-canvas px-4">
          <h2 id="how-it-works-phone" className="text-center text-3xl font-semibold">How it works</h2>
          {/* Keyed so the stack expands from the centre as the takeover lands. */}
          <div
            key={entered ? "shown" : "waiting"}
            className={`grid w-full max-w-sm transition-[scale,opacity] duration-500 ease-out motion-reduce:transition-none starting:scale-60 starting:opacity-0 ${entered ? "scale-100 opacity-100" : "scale-60 opacity-0"}`}
          >
            {STEPS.map(({ title }, index) => {
              const live = index === step;
              const last = index === STEPS.length - 1;
              return (
                // One cell for the whole stack, so each card tears away over
                // the next and the cell keeps the height of the card below.
                // A torn card's cell still covers the stack from above, so it
                // lets taps through to the live card under it.
                <div
                  key={title}
                  className={`relative col-start-1 row-start-1 ${index < step ? "pointer-events-none" : ""}`}
                  style={{ zIndex: STEPS.length - index }}
                >
                  {index < step ? (
                    <TornCard index={index} />
                  ) : live && !last ? (
                    <button
                      type="button"
                      ref={(node) => { cards.current[index] = node; }}
                      onClick={() => goTo(index + 1)}
                      aria-current="step"
                      className={`${CARD} ${TAPPABLE} ${FACE}`}
                    >
                      <PhoneFace index={index} written={entered} />
                    </button>
                  ) : (
                    // The last card, and every card still under the stack: no
                    // next step to offer, and nothing for a reader to find.
                    <div
                      ref={(node) => { cards.current[index] = node; }}
                      tabIndex={live ? -1 : undefined}
                      aria-current={live ? "step" : undefined}
                      aria-hidden={live ? undefined : true}
                      inert={live ? undefined : true}
                      className={`${CARD} ${FACE}`}
                    >
                      <PhoneFace index={index} written={live && entered} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p role="status" className="sr-only">
            {announce(step)}
          </p>
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <>
      <section aria-labelledby="how-it-works" className="hidden space-y-8 md:block">
        <h2 id="how-it-works" className="text-center text-3xl font-semibold">How it works</h2>
        <SlidingCard />
      </section>
      <PhoneStack />
    </>
  );
}
