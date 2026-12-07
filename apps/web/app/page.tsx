// Home: the signed-in organizer's receipts grouped by what each needs next, or the public landing
// for a signed-out visitor. Spec: docs/specs/bills/list-screen.md.
import { Suspense } from "react";
import { currentUserId } from "@project/auth";
import { listReceiptSummaries } from "@project/domain";
import { BillList } from "./BillList";
import { EmptyState } from "@/app/components/EmptyState";
import { HowItWorks } from "@/app/components/HowItWorks";
import { LoadingState } from "@/app/components/LoadingState";
import { Button } from "@/app/components/ui/button";
import { deleteDialogCopy, LIST_HEADING_ID, receiptName, receiptSection, toBillRowProps } from "@/app/lib/format";
import { LOGIN_PATH } from "@/app/lib/page-access";
import logo from "./logo.svg";

export const dynamic = "force-dynamic";

const NEW_RECEIPT_HREF = "/receipts/new";

// The landing's entry sequence (bills/list-screen.md, "Entry sequence"). Each
// half is the whole logo clipped to one side of it, so the two together are the
// logo until they tear apart; the timing lives in globals.css.
const TEAR_HALF = "pointer-events-none absolute top-1/2 left-1/2 -mt-14 -ml-14 size-28 opacity-0 motion-reduce:animate-none";

const TAGLINE_WORDS = ["Scan", "Share", "Settle"];

// Each word waits its turn. A phone has no timer: the word carries its own view
// timeline, so the scroll is the clock — it fades up over a third of a screen
// of it, starting once the word has risen past the lower part of the viewport,
// which is why the range is measured over the whole crossing rather than the
// word's entry. From `md` up the three are in a row across the screen and
// arrive left to right after the figure above has settled; the shorthand in
// each token puts the view timeline back to `auto` there.
const TAGLINE_WORD =
  "flex min-h-[34svh] items-center md:min-h-0 [animation-name:word-in] [animation-duration:auto] [animation-fill-mode:both] [animation-timing-function:linear] [animation-timeline:view()] [animation-range:cover_40%_cover_64%] motion-reduce:animate-none";

// Static, because Tailwind reads class names as they are written.
const TAGLINE_TIMED = ["md:animate-word-1", "md:animate-word-2", "md:animate-word-3"];

// "Bill" wears a gradient twice its own height — brand over ink — clipped to
// the glyphs, resting where only brand shows. `fill-down` slides it there.
const BILL_FILL =
  "bg-[image:linear-gradient(to_bottom,var(--color-brand)_0_50%,var(--color-ink)_50%_100%)] bg-[length:100%_200%] bg-[position:0_0] bg-clip-text text-transparent animate-fill-down motion-reduce:animate-none";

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
    return (
      <div className="space-y-10">
        {/* A phone shows the logo alone, so How it works arrives on the scroll
            that follows (bills/list-screen.md, "Landing steps"). */}
        <div className="flex min-h-[calc(100svh-9rem)] flex-col items-center gap-6 text-center md:min-h-[45vh]">
          {/* Logo and app name sit at the top, under the header; the tagline
              takes the rest of the screen. */}
          <div className="flex w-full flex-col items-center gap-4">
            {/* Hidden until the halves have tucked away, so the figure the
                sequence ends on is this one. */}
            <img src={logo.src} alt="" width={112} height={112} className="animate-logo-settle motion-reduce:animate-none" />
            {/* The halves tear apart along the title's line. Clipping the
                overflow sideways keeps them off a narrow screen's scrollbar
                while they still show above and below the line. */}
            <div className="relative w-full overflow-x-clip [--tear:clamp(6rem,36vw,10rem)]">
              <img src={logo.src} alt="" aria-hidden="true" width={112} height={112} className={`${TEAR_HALF} animate-tear-left [clip-path:inset(0_50%_0_0)]`} />
              <img src={logo.src} alt="" aria-hidden="true" width={112} height={112} className={`${TEAR_HALF} animate-tear-right [clip-path:inset(0_0_0_50%)]`} />
              {/* Painted in the page's own background, so the halves slide
                  behind the word rather than through it. */}
              <h1 className="relative inline-block animate-unfold bg-canvas px-3 text-5xl font-bold motion-reduce:animate-none sm:text-6xl">
                Split <span className={BILL_FILL}>Bill</span>
              </h1>
            </div>
          </div>
          {/* A phone reads the words down the scroll, one screenful apart, the
              first below the fold so every one of them arrives on a scroll —
              which puts them under Sign in, so the screen the visitor lands on
              is not mostly the gap above them. A wide screen lays them across
              it, wider than the column. */}
          <h2 className="order-last my-auto flex flex-col items-center pt-[6svh] text-[clamp(3rem,20vw,7rem)] leading-[0.95] font-bold tracking-tight md:w-[calc(100vw-4rem)] md:max-w-6xl md:order-none md:flex-row md:justify-between md:pt-0 md:text-[clamp(2.5rem,7vw,6rem)]">
            {TAGLINE_WORDS.map((word, index) => (
              <span key={word} className={`${TAGLINE_WORD} ${TAGLINE_TIMED[index]}`}>{word}</span>
            ))}
          </h2>
          <Button asChild className="mt-6 min-h-12 px-8 text-lg">
            <a href={LOGIN_PATH}>Get Started</a>
          </Button>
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
