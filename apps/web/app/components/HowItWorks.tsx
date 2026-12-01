"use client";

// How-it-works steps on the signed-out landing: one card that slides across a
// wide screen, or a stack that scrolls step to step on a phone.
// Spec: docs/specs/bills/list-screen.md, "Landing steps".
import { useRef, useState } from "react";

const STEPS = [
  { title: "Scan Your Receipt", detail: "Using AI-powered receipt scanner", fill: "bg-person-1" },
  { title: "Invite Your Friends", detail: "Split with as many people as you want", fill: "bg-person-2" },
  { title: "Choose Your Items", detail: "Each person grabs what they ordered", fill: "bg-person-3" },
  { title: "Get Your Bill", detail: "Receive a personalized list with what you owe", fill: "bg-person-4" },
];

const CARD =
  "flex w-full cursor-pointer flex-col items-center justify-center gap-4 rounded-card border border-line bg-surface p-6 text-center shadow-sm outline-none hover:border-brand focus-visible:ring-[3px] focus-visible:ring-brand/50";

const nextIndex = (index: number) => (index + 1) % STEPS.length;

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
    <div className="hidden md:block">
      {/* Wider than the page's column: the card travels across the screen. */}
      <div className="relative left-1/2 w-[calc(100vw-4rem)] max-w-6xl -translate-x-1/2">
        {/* A third of the track, so two thirds of travel over the three moves. */}
        <div
          className="w-1/3 transition-transform duration-500 ease-in-out motion-reduce:transition-none"
          style={{ transform: `translateX(${(step * 200) / (STEPS.length - 1)}%)` }}
        >
          <button type="button" onClick={() => setStep(nextIndex(step))} className={`${CARD} min-h-80`}>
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
          {`Step ${step + 1} of ${STEPS.length}: ${STEPS[step].title}. ${STEPS[step].detail}`}
        </p>
      </div>
    </div>
  );
}

function ScrollingCards() {
  const cards = useRef<(HTMLButtonElement | null)[]>([]);

  function goTo(index: number) {
    const card = cards.current[index];
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "center" });
  }

  return (
    <ol className="space-y-6 md:hidden">
      {STEPS.map(({ title }, index) => (
        <li key={title}>
          <button
            type="button"
            ref={(card) => { cards.current[index] = card; }}
            onClick={() => goTo(nextIndex(index))}
            className={`${CARD} min-h-[70svh]`}
          >
            <StepContent index={index} />
          </button>
        </li>
      ))}
    </ol>
  );
}

export function HowItWorks() {
  return (
    <section aria-labelledby="how-it-works" className="space-y-8">
      <h2 id="how-it-works" className="text-center text-3xl font-semibold">How it works</h2>
      <SlidingCard />
      <ScrollingCards />
    </section>
  );
}
