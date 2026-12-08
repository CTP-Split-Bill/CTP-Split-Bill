// Home: the signed-in organizer's receipts grouped by what each needs next, or the public landing
// for a signed-out visitor. Spec: docs/specs/bills/list-screen.md.
import { type CSSProperties, Fragment, Suspense } from "react";
import { preload } from "react-dom";
import { currentUserId } from "@project/auth";
import { listReceiptSummaries } from "@project/domain";
import { BillList } from "./BillList";
import { EmptyState } from "@/app/components/EmptyState";
import { HowItWorks } from "@/app/components/HowItWorks";
import { LoadingState } from "@/app/components/LoadingState";
import { Button } from "@/app/components/ui/button";
import { deleteDialogCopy, LIST_HEADING_ID, receiptName, receiptSection, toBillRowProps } from "@/app/lib/format";
import { LOGIN_PATH } from "@/app/lib/page-access";
// The hero photo (bills/list-screen.md). Imported, like the logo, so it is
// served under /_next/static, which middleware leaves open to signed-out
// visitors; `public/` is behind sign-in.
import hero from "./hero/dinner.jpg";
import logo from "./logo.svg";

export const dynamic = "force-dynamic";

const NEW_RECEIPT_HREF = "/receipts/new";

// The landing's entry sequence (bills/list-screen.md, "Entry sequence"). Each
// half is the whole logo clipped to one side of it, so the two together are the
// logo until they tear apart; the timing lives in globals.css.
const TEAR_HALF = "pointer-events-none absolute top-1/2 left-1/2 -mt-14 -ml-14 size-28 opacity-0 motion-reduce:animate-none";

const TAGLINE_WORDS = ["Scan", "Share", "Settle"];

// The line under Get Started, a word at a time.
const LINE_WORDS = ["Making", "your", "night", "out", "simpler"];

// Each word waits its turn, and the scroll is the clock: the word carries its
// own view timeline and fades up over a stretch of it, starting once it has
// risen past the lower part of the viewport, which is why the range is
// measured over the whole crossing rather than the word's entry. A browser
// without view timelines runs the zero-length animation and shows the word.
// From `md` up the three are in a row and arrive left to right, each a little
// further into the crossing than the one before.
const TAGLINE_WORD =
  "flex min-h-[34svh] items-center md:min-h-0 [animation-name:word-in] [animation-duration:auto] [animation-fill-mode:both] [animation-timing-function:linear] [animation-timeline:view()] [animation-range:cover_40%_cover_64%] motion-reduce:animate-none";

// Static, because Tailwind reads class names as they are written.
const TAGLINE_STAGGER = [
  "md:[animation-range:cover_5%_cover_30%]",
  "md:[animation-range:cover_12%_cover_37%]",
  "md:[animation-range:cover_19%_cover_44%]",
];

// "Bill" wears a gradient twice its own height — teal over white — clipped to
// the glyphs, resting where only teal shows. `fill-down` slides it there.
const BILL_FILL =
  "bg-[image:linear-gradient(to_bottom,var(--color-brand-on-photo)_0_50%,var(--color-on-photo)_50%_100%)] bg-[length:100%_200%] bg-[position:0_0] bg-clip-text text-transparent animate-fill-down motion-reduce:animate-none";

// Errors propagate to the root error boundary (app/error.tsx).
async function ReceiptList({ userId }: { userId: string }) {
  const receipts = await listReceiptSummaries(userId);
  const empty = (
    <EmptyState
      title="No bills yet"
      message="Scan a receipt to split it."
      actionLabel="New receipt"
      actionHref={NEW_RECEIPT_HREF}
    />
  );
  return (
    <BillList
      empty={empty}
      items={receipts.map((receipt) => ({
        id: receipt.id,
        name: receiptName(receipt),
        section: receiptSection(receipt),
        row: toBillRowProps(receipt),
        dialog: deleteDialogCopy(receipt),
        outstanding: receipt.outstanding,
        unpaidCount: receipt.unpaidCount,
      }))}
    />
  );
}

export default async function Home() {
  // `/` is public (auth/sign-in.md); a signed-out visitor gets the landing.
  const userId = await currentUserId();
  if (!userId) {
    // Asked for in the head, ahead of the stylesheet's own requests, so the
    // photo is there from the first paint.
    preload(hero.src, { as: "image", fetchPriority: "high" });
    return (
      <div className="space-y-10">
        {/* The hero, edge to edge from the header down (the column's top
            padding taken back). The track is the scroll the hero holds the
            screen for; globals.css sizes it, and the moves that run on it. */}
        <div className="landing-hero-track relative left-1/2 -mt-10 w-screen -translate-x-1/2">
          <section aria-labelledby="landing-title" className="landing-hero overflow-hidden">
            <img
              src={hero.src}
              alt=""
              fetchPriority="high"
              className="absolute inset-0 size-full object-cover object-[50%_40%]"
            />
            <div className="absolute inset-0 bg-scrim" />
            <div className="relative mx-auto flex h-full max-w-2xl flex-col items-center justify-center gap-6 px-4 text-center text-on-photo">
              <div className="flex w-full flex-col items-center gap-4">
                {/* Hidden until the halves have tucked away, so the figure the
                    sequence ends on is this one. The scroll fades it out from
                    its wrapper, apart from the clock that brought it in. */}
                <div className="landing-logo-out">
                  <img src={logo.src} alt="" width={112} height={112} className="animate-logo-settle motion-reduce:animate-none" />
                </div>
                {/* The halves tear apart along the title's line. Clipping the
                    overflow sideways keeps them off a narrow screen's scrollbar
                    while they still show above and below the line. */}
                <div className="landing-title-up relative w-full overflow-x-clip [--tear:clamp(6rem,36vw,10rem)]">
                  <img src={logo.src} alt="" aria-hidden="true" width={112} height={112} className={`${TEAR_HALF} animate-tear-left [clip-path:inset(0_50%_0_0)]`} />
                  <img src={logo.src} alt="" aria-hidden="true" width={112} height={112} className={`${TEAR_HALF} animate-tear-right [clip-path:inset(0_0_0_50%)]`} />
                  <h1 id="landing-title" className="relative inline-block animate-unfold px-3 text-5xl font-bold motion-reduce:animate-none sm:text-6xl">
                    Split <span className={BILL_FILL}>Bill</span>
                  </h1>
                </div>
              </div>
              <Button asChild className="mt-2 min-h-12 px-8 text-lg">
                <a href={LOGIN_PATH}>Get Started</a>
              </Button>
              {/* Each word fades in on its own, left to right; `--word` is its
                  place in line, which globals.css turns into its start time. */}
              <p className="landing-line font-heading text-xl font-medium md:text-2xl">
                {LINE_WORDS.map((word, index) => (
                  <Fragment key={word}>
                    {index > 0 && " "}
                    <span className="landing-line-word inline-block" style={{ "--word": index } as CSSProperties}>{word}</span>
                  </Fragment>
                ))}
              </p>
            </div>
          </section>
        </div>
        {/* A phone reads the words down the scroll, a third of a screen apart.
            A wide screen lays them across it, wider than the column. */}
        <div className="flex flex-col items-center">
          <h2 className="flex flex-col items-center text-[clamp(3rem,20vw,7rem)] leading-[0.95] font-bold tracking-tight md:w-[calc(100vw-4rem)] md:max-w-6xl md:flex-row md:justify-between md:py-[10svh] md:text-[clamp(2.5rem,7vw,6rem)]">
            {TAGLINE_WORDS.map((word, index) => (
              <span key={word} className={`${TAGLINE_WORD} ${TAGLINE_STAGGER[index]}`}>{word}</span>
            ))}
          </h2>
        </div>
        <HowItWorks />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between gap-4">
        {/* Focus lands here after a delete removes the focused card. */}
        <h1 id={LIST_HEADING_ID} tabIndex={-1} className="text-2xl font-bold focus:outline-none">
          Your bills
        </h1>
        <Button asChild className="min-h-11">
          <a href={NEW_RECEIPT_HREF}>New receipt</a>
        </Button>
      </header>
      <Suspense fallback={<LoadingState label="Loading bills" rows={2} />}>
        <ReceiptList userId={userId} />
      </Suspense>
    </div>
  );
}
